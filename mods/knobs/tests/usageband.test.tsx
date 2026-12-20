import { expect, mock, test } from 'claude-code/testing'

import { withDefaults } from '../hooks/readable'
import { WEEK_MS } from '../hooks/usage'

const RESET = '2026-12-21T12:00:00.000Z'
const START = Date.parse(RESET) - WEEK_MS
const DAY = 24 * 60 * 60 * 1000

const BAND = {
  plugin: 'knobs',
  component: 'AbovePrompt',
  surface: 'desktop',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 20,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 19 },
    view: {},
  },
} as const

const MENU = { plugin: 'knobs', component: 'ContextMenu', surface: 'desktop', props: {} } as const

type Body = Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>
type On = Parameters<Body>[1]
type $ = Parameters<Body>[0]

/** Starts the session with these stored settings; the usage store answers versioned reads as the kit does. */
async function start($: $, on: On, usage: object = {}) {
  const stored = new Map<string, unknown>([['settings', { usage }]])
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  on('store.get', (_, e) =>
    e.key === 'settings' ? { value: stored.get('settings') as never } : { value: { value: stored.get(e.key), version: 0 } as never },
  )
  on('store.set', (_, e) => {
    stored.set(e.key, e.value)
    return { value: undefined as never }
  })
  on('ui.status', () => ({ value: undefined }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 't' } as never }))
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.list', () => ({ value: [] as never }))
  on('session.usage', () => ({ value: { rateLimits: [] } as never }))
  on('session.measure', () => ({ changed: ['rateLimits'] }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as never)
}

async function measure($: $, percentUsed: number) {
  const limits = [{ kind: 'seven_day', percentUsed, resetsAt: RESET }]
  await $.session.measure({ context: {}, rateLimits: limits, changed: ['rateLimits'] } as never)
}

async function bandAlt(ui: { find: (q: { type: string }) => Promise<{ props: Record<string, unknown> } | undefined> }) {
  return String((await ui.find({ type: 'Svg' }))?.props.alt ?? '')
}

test('the right-click row shows the usage graph above the message box, then it hides', async ($, on) => {
  const clock = mock.clock(on, { now: START + 2 * DAY })
  await start($, on)

  // No limit read yet: no row.
  let menu = await $.ui.mount(MENU as never)
  expect(await menu.find({ type: 'Button', key: 'knobs-usage' } as never)).toBeUndefined()
  await menu.unmount()

  await measure($, 19)
  menu = await $.ui.mount(MENU as never)
  expect((await menu.find({ type: 'Button', key: 'knobs-usage' } as never))?.text).toBe('Usage graph')
  await menu.press({ key: 'knobs-usage' })
  await menu.unmount()

  const ui = await $.ui.mount(BAND as never)
  expect(await bandAlt(ui)).toContain('19% of the weekly limit used')
  await ui.unmount()

  menu = await $.ui.mount(MENU as never)
  expect((await menu.find({ type: 'Button', key: 'knobs-usage' } as never))?.text).toBe('Hide usage graph')
  await menu.unmount()

  await clock.advance(10_000)
  const after = await $.ui.mount(BAND as never)
  expect(await after.find({ type: 'Svg' })).toBeUndefined()
  await after.unmount()
})

test('Until hidden keeps the graph up until the row hides it', async ($, on) => {
  const clock = mock.clock(on, { now: START + 2 * DAY })
  await start($, on, { graphFor: 'always' })
  await measure($, 19)

  let menu = await $.ui.mount(MENU as never)
  await menu.press({ key: 'knobs-usage' })
  await menu.unmount()
  await clock.advance(60_000)
  const ui = await $.ui.mount(BAND as never)
  expect(await bandAlt(ui)).toContain('19%')
  await ui.unmount()

  menu = await $.ui.mount(MENU as never)
  await menu.press({ key: 'knobs-usage' })
  await menu.unmount()
  const after = await $.ui.mount(BAND as never)
  expect(await after.find({ type: 'Svg' })).toBeUndefined()
  await after.unmount()
})

test('a reminder shows the graph, and the message only when asked for', async ($, on) => {
  mock.clock(on, { now: START + 2 * DAY })
  const toasts: string[] = []
  on('ui.toast', (_, e) => {
    toasts.push((e as { text: string }).text)
    return { value: undefined as never }
  })
  await start($, on, { reminders: 'graph' })
  // 70% on day 3 is well ahead of an even pace.
  await measure($, 70)

  const ui = await $.ui.mount(BAND as never)
  expect(await bandAlt(ui)).toContain('70%')
  await ui.unmount()
  expect(toasts).toEqual([])
})

test('the old on/off reminders setting becomes a mode', async () => {
  expect(withDefaults({ usage: { reminders: true } }).usage).toEqual({ reminders: 'both', graphFor: '10' })
  expect(withDefaults({ usage: { reminders: false } }).usage.reminders).toBe('off')
  expect(withDefaults({ usage: { graphFor: '30' } }).usage.graphFor).toBe('30')
})
