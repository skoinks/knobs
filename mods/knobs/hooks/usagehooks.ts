import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

import type { UsageHistory, UsageSettings, UsageShown, UsageView } from '../types'
import { DEFAULTS } from './readable'
import { EMPTY, FIVE_HOURS, WEEK, chart, fiveReminderFor, record, reminderFor, series, view, windowKey } from './usage'
import { showUsageGraph } from './usageband'
import type { Reminder, Span } from './usage'

// Each file that reads a value declares its atom; register.tsx declares the same ones.
const settings = atom({ plugin: 'knobs', key: 'settings' } as const, DEFAULTS, { shape: 'settings-16' })
const usage = atom({ plugin: 'knobs', key: 'usage' } as const, null as UsageShown | null, { shape: 'usage-4' })
const usageFive = atom({ plugin: 'knobs', key: 'usageFive' } as const, null as UsageShown | null, { shape: 'usage-4' })

function history(stored: unknown): UsageHistory {
  const h = stored as Partial<UsageHistory> | undefined
  return Array.isArray(h?.weeks) && h?.reminded && typeof h.reminded === 'object' ? (h as UsageHistory) : EMPTY
}

type Meter = {
  kind: string
  storeKey: string
  span: Span
  remind: (v: UsageView) => Reminder | undefined
}

const METERS: Meter[] = [
  { kind: 'seven_day', storeKey: 'usage', span: WEEK, remind: reminderFor },
  { kind: 'five_hour', storeKey: 'usageFive', span: FIVE_HOURS, remind: fiveReminderFor },
]

async function show($: EngineInterface, m: Meter, h: UsageHistory, v: UsageView): Promise<void> {
  const shown: UsageShown = { view: v, chart: chart(h, v.resetsAt, m.span), series: series(h, v.resetsAt, m.span), isWeek: m.span === WEEK }
  if (m.kind === 'five_hour') await update($, usageFive, () => shown)
  else await update($, usage, () => shown)
}

/** Logs one window, updates the pane's view, and reminds once per window when it calls for it. */
async function logWindow($: EngineInterface, m: Meter, limit: SessionRateLimit, reminders: UsageSettings['reminders']): Promise<void> {
  if (!limit.resetsAt) return
  const resetsAt = windowKey(limit.resetsAt)
  const now = await $.clock.now()
  if (Date.parse(resetsAt) <= now) return
  // Plain reads: a versioned read has come back empty for a stored key, and the write then replaced
  // the history. Two sessions writing at once can lose one reading, which the next one makes up.
  const stored = await $.store.get(m.storeKey)
  if (stored !== undefined && history(stored) === EMPTY) {
    $.ui.log(`knobs: stored ${m.storeKey} history is not in the expected shape; left as it is`)
    return
  }
  let h = record(history(stored), now, limit.percentUsed, resetsAt, m.span)
  const v = view(h, now, limit.percentUsed, resetsAt, m.span)
  const reminder = reminders !== 'off' ? m.remind(v) : undefined
  const done = h.reminded[resetsAt] ?? []
  const remind = reminder && !done.includes(reminder.key) ? reminder : undefined
  if (remind) h = { ...h, reminded: { ...h.reminded, [resetsAt]: [...done, remind.key] } }
  await $.store.set(m.storeKey, h)
  if (remind && (reminders === 'message' || reminders === 'both')) $.ui.toast(remind.text)
  await show($, m, h, v)
  if (remind && (reminders === 'graph' || reminders === 'both')) await showUsageGraph($)
}

/** Logs every window the limits report: the week always, the 5-hour window only on plans that have one. */
export async function takeUsage($: EngineInterface, limits: readonly SessionRateLimit[]): Promise<void> {
  const reminders = (await read($, settings)).usage.reminders
  for (const m of METERS) {
    const limit = limits.find(l => l.kind === m.kind)
    if (limit) await logWindow($, m, limit, reminders)
  }
}

/**
 * Shows the latest logged reading of each current window, from whichever session logged it.
 * An idle session's own figures are as old as its last reply, so they only count where nothing is logged.
 */
export async function sampleUsage($: EngineInterface): Promise<void> {
  try {
    const now = await $.clock.now()
    const missing: string[] = []
    for (const m of METERS) {
      const h = history(await $.store.get(m.storeKey))
      const week = h.weeks.filter(w => Date.parse(w.resetsAt) > now && w.readings.length > 0).at(-1)
      if (week) await show($, m, h, view(h, now, week.readings.at(-1)!.pct, week.resetsAt, m.span))
      else missing.push(m.kind)
    }
    if (missing.length) await takeUsage($, (await $.session.usage()).rateLimits.filter(l => missing.includes(l.kind)))
  } catch {
    // Off a subscription there are no windows to read.
  }
}

/** The usage meters: fed by every measure of the session. */
export function registerUsage(on: Parameters<Register>[0]): void {
  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      await takeUsage($, e.rateLimits).catch(error => $.ui.log(`knobs: usage not logged: ${String(error)}`))
    } else if (!(await read($, usage))) {
      await sampleUsage($)
    }
    return next(e)
  })
}
