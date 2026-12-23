import { expect, mock, test } from 'claude-code/testing'

import { EMPTY, FIVE_HOURS, WEEK_MS, chart, describe, describeFive, fiveReminderFor, pctAt, record, reminderFor, view, windowKey } from '../hooks/usage'

const DAY = 24 * 60 * 60 * 1000
const RESET = '2026-12-21T12:00:00.000Z'
const START = Date.parse(RESET) - WEEK_MS
const LAST_RESET = new Date(Date.parse(RESET) - WEEK_MS).toISOString()

// A past week that ran at 10% a day.
function pastWeek() {
  let h = EMPTY
  for (let d = 0; d <= 7; d++) h = record(h, START - WEEK_MS + d * DAY, d * 10, LAST_RESET)
  return h
}

test('readings are kept at most hourly unless the percentage moves', async () => {
  let h = record(EMPTY, START, 5, RESET)
  h = record(h, START + 60_000, 5.4, RESET)
  h = record(h, START + 120_000, 7, RESET)
  expect(h.weeks[0]!.readings.map(r => r.pct)).toEqual([5, 7])
})

test('the usual pace comes from past weeks at the same point', async () => {
  const h = record(pastWeek(), START + 3.5 * DAY, 50, RESET)
  const v = view(h, START + 3.5 * DAY, 50, RESET)
  expect(v).toMatchObject({ day: 4, even: 50, usual: 35, weeksKnown: 1 })
  expect(describe(v)).toBe('50% of the weekly limit used, day 4 of 7 (usually 35% by now).')
  expect(pctAt(h.weeks[0]!, 0.5)).toBe(35)
})

test('an early reset ends what a past week adds to the usual pace', async () => {
  let h = EMPTY
  for (const [d, pct] of [[0, 0], [2, 40], [4, 80], [4.1, 0], [6, 10]] as const) h = record(h, START - WEEK_MS + d * DAY, pct, LAST_RESET)
  expect(pctAt(h.weeks[0]!, 3 / 7)).toBe(60)
  expect(pctAt(h.weeks[0]!, 6 / 7)).toBeUndefined()
  expect(view(h, START + 6 * DAY, 90, RESET).usual).toBeUndefined()
  // The week the reset happens in still draws all its readings.
  expect(chart(h, LAST_RESET).match(/<polyline[^>]*#5b8fd1/)![0].match(/,/g)).toHaveLength(5)
})

test('a reminder comes near the reset with much unused, or when well ahead of usual', async () => {
  const late = view(EMPTY, Date.parse(RESET) - 20 * 60 * 60 * 1000, 40, RESET)
  expect(reminderFor(late)?.key).toBe('under')
  const ahead = view(pastWeek(), START + 2 * DAY, 60, RESET)
  expect(reminderFor(ahead)?.key).toBe('ahead')
  const fine = view(EMPTY, START + 3 * DAY, 45, RESET)
  expect(reminderFor(fine)).toBeUndefined()
})

test('the chart draws this week and the usual week', async () => {
  const h = record(pastWeek(), START + DAY, 12, RESET)
  const svg = chart(h, RESET)
  expect(svg.match(/<polyline/g)).toHaveLength(2)
})

test('a measure logs the week, shows it in /knobs and reminds once', async ($, on) => {
  mock.clock(on, { now: Date.parse(RESET) - 10 * 60 * 60 * 1000 })
  const stored = new Map<string, unknown>()
  const toasts: string[] = []
  on('store.get', (_, e) => ({ value: stored.get(e.key) as never }))
  on('store.set', (_, e) => {
    stored.set(e.key, e.value)
    return { value: undefined as never }
  })
  on('ui.toast', (_, e) => {
    toasts.push(String((e as { text?: string }).text))
    return { value: undefined as never }
  })
  on('session.measure', () => ({ changed: ['rateLimits'] }) as never)
  const limits = [
    { kind: 'seven_day', percentUsed: 35, resetsAt: RESET },
    { kind: 'five_hour', percentUsed: 8, resetsAt: new Date(Date.parse(RESET) - 8 * 60 * 60 * 1000).toISOString() },
  ]
  await $.session.measure({ context: {}, rateLimits: limits, changed: ['rateLimits'] } as never)
  await $.session.measure({ context: {}, rateLimits: limits, changed: ['rateLimits'] } as never)
  expect(toasts).toHaveLength(1)
  expect(toasts[0]).toContain('65% of it is unused')
  expect((stored.get('usage') as { weeks: unknown[] }).weeks).toHaveLength(1)

  const ui = await $.ui.mount({
    plugin: 'knobs',
    component: 'Pane',
    requestId: 'knobs',
    surface: 'desktop',
    props: { title: 'Knobs', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
  } as never)
  expect((await ui.find({ type: 'Text', text: /weekly limit used/ }))?.text).toContain('35% of the weekly limit used, day 7 of 7')
  expect((await ui.find({ type: 'Text', text: /5-hour limit used/ }))?.text).toBe('8% of the 5-hour limit used, 2h left (even pace 60%).')
  expect((stored.get('usageFive') as { weeks: unknown[] }).weeks).toHaveLength(1)
  await ui.unmount()
})

test('without a 5-hour limit reported, no 5-hour meter shows', async ($, on) => {
  mock.clock(on, { now: Date.parse(RESET) - 10 * 60 * 60 * 1000 })
  const stored = new Map<string, unknown>()
  on('store.get', (_, e) => ({ value: stored.get(e.key) as never }))
  on('store.set', (_, e) => {
    stored.set(e.key, e.value)
    return { value: undefined as never }
  })
  on('ui.toast', () => ({ value: undefined as never }))
  on('session.measure', () => ({ changed: ['rateLimits'] }) as never)
  await $.session.measure({ context: {}, rateLimits: [{ kind: 'seven_day', percentUsed: 35, resetsAt: RESET }], changed: ['rateLimits'] } as never)
  expect(stored.has('usageFive')).toBe(false)
  const ui = await $.ui.mount({
    plugin: 'knobs',
    component: 'Pane',
    requestId: 'knobs',
    surface: 'desktop',
    props: { title: 'Knobs', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
  } as never)
  expect(await ui.find({ type: 'Text', text: /5-hour limit/ })).toBeUndefined()
  await ui.unmount()
})

test('a 5-hour window reminds only when well ahead of pace', async () => {
  const reset = '2026-12-21T15:00:00.000Z'
  const start = Date.parse(reset) - FIVE_HOURS.ms
  const ahead = view(EMPTY, start + 60 * 60 * 1000, 70, reset, FIVE_HOURS)
  expect(ahead).toMatchObject({ day: 2, even: 20, minutesLeft: 240 })
  expect(fiveReminderFor(ahead)?.text).toBe('You are ahead of your even pace: 70% of the 5-hour limit used with 4h left.')
  expect(fiveReminderFor(view(EMPTY, start + 4.5 * 60 * 60 * 1000, 10, reset, FIVE_HOURS))).toBeUndefined()
  expect(describeFive(view(EMPTY, start + 90 * 60 * 1000, 25, reset, FIVE_HOURS))).toBe('25% of the 5-hour limit used, 3h 30m left (even pace 30%).')
  expect(chart(record(EMPTY, start + 60_000, 5, reset, FIVE_HOURS), reset, FIVE_HOURS).match(/stroke-opacity="0.15"/g)).toHaveLength(4)
})

test('a reset time that drifts by seconds keys the same window', async () => {
  expect(windowKey('2026-12-21T12:00:01.500Z')).toBe(windowKey('2026-12-21T11:59:58.000Z'))
  expect(windowKey('2026-12-21T12:00:00.000Z')).toBe('2026-12-21T12:00:00.000Z')
})

test('a measure adds to the stored history and never replaces it', async ($, on) => {
  mock.clock(on, { now: START + 3 * DAY })
  const stored = new Map<string, unknown>([['usage', pastWeek()]])
  on('store.get', (_, e) => ({ value: stored.get(e.key) as never }))
  on('store.set', (_, e) => {
    stored.set(e.key, e.value)
    return { value: undefined as never }
  })
  on('ui.toast', () => ({ value: undefined as never }))
  on('session.measure', () => ({ changed: ['rateLimits'] }) as never)
  await $.session.measure({ context: {}, rateLimits: [{ kind: 'seven_day', percentUsed: 30, resetsAt: RESET }], changed: ['rateLimits'] } as never)
  const weeks = (stored.get('usage') as { weeks: { resetsAt: string; readings: unknown[] }[] }).weeks
  expect(weeks.map(w => w.resetsAt)).toEqual([LAST_RESET, RESET])
  expect(weeks[0]!.readings).toHaveLength(8)

  // A stored value in some other shape is left alone.
  stored.set('usage', { something: 'else' })
  await $.session.measure({ context: {}, rateLimits: [{ kind: 'seven_day', percentUsed: 31, resetsAt: RESET }], changed: ['rateLimits'] } as never)
  expect(stored.get('usage')).toEqual({ something: 'else' })
})

test('a session that starts with old figures shows the logged reading and logs nothing', async ($, on) => {
  mock.clock(on, { now: START + 3 * DAY })
  const logged = record(pastWeek(), START + 2.9 * DAY, 40, RESET)
  const stored = new Map<string, unknown>([['usage', logged]])
  const writes: string[] = []
  on('store.get', (_, e) => ({ value: stored.get(e.key) as never }))
  on('store.set', (_, e) => {
    writes.push(e.key)
    stored.set(e.key, e.value)
    return { value: undefined as never }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined as never }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 't' } as never }))
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('agent.list', () => ({ value: [] as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { rateLimits: [{ kind: 'seven_day', percentUsed: 12, resetsAt: RESET }] } as never }))
  on('session.measure', () => ({ changed: ['context'] }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as never)
  await $.session.measure({ context: {}, rateLimits: [{ kind: 'seven_day', percentUsed: 12, resetsAt: RESET }], changed: ['context'] } as never)
  expect(writes.filter(k => k === 'usage')).toEqual([])
  expect(stored.get('usage')).toEqual(logged)
  const ui = await $.ui.mount({
    plugin: 'knobs',
    component: 'Pane',
    requestId: 'knobs',
    surface: 'desktop',
    props: { title: 'Knobs', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
  } as never)
  expect((await ui.find({ type: 'Text', text: /weekly limit used/ }))?.text).toContain('40% of the weekly limit used')
  await ui.unmount()
})
