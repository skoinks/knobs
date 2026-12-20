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

// Sessions share the history: each write lands only on the version it read, and tries again on a miss.
const TRIES = 4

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

/** Logs one window, updates the pane's view, and reminds once per window when it calls for it. */
async function logWindow($: EngineInterface, m: Meter, limit: SessionRateLimit, reminders: UsageSettings['reminders']): Promise<void> {
  if (!limit.resetsAt) return
  const resetsAt = windowKey(limit.resetsAt)
  const now = await $.clock.now()
  for (let i = 0; i < TRIES; i++) {
    const held = await $.store.get(m.storeKey, { isVersioned: true })
    let h = record(history(held.value), now, limit.percentUsed, resetsAt, m.span)
    const v = view(h, now, limit.percentUsed, resetsAt, m.span)
    const reminder = reminders !== 'off' ? m.remind(v) : undefined
    const done = h.reminded[resetsAt] ?? []
    const remind = reminder && !done.includes(reminder.key) ? reminder : undefined
    if (remind) h = { ...h, reminded: { ...h.reminded, [resetsAt]: [...done, remind.key] } }
    const wrote = await $.store.set(m.storeKey, h, { ifVersion: held.version })
    if (wrote && !wrote.isSet) continue
    // Only the session whose write landed shows the reminder.
    if (remind && (reminders === 'message' || reminders === 'both')) $.ui.toast(remind.text)
    const shown: UsageShown = { view: v, chart: chart(h, resetsAt, m.span), series: series(h, resetsAt, m.span), isWeek: m.span === WEEK }
    if (m.kind === 'five_hour') await update($, usageFive, () => shown)
    else await update($, usage, () => shown)
    if (remind && (reminders === 'graph' || reminders === 'both')) await showUsageGraph($)
    return
  }
}

/** Logs every window the limits report: the week always, the 5-hour window only on plans that have one. */
export async function takeUsage($: EngineInterface, limits: readonly SessionRateLimit[]): Promise<void> {
  const reminders = (await read($, settings)).usage.reminders
  for (const m of METERS) {
    const limit = limits.find(l => l.kind === m.kind)
    if (limit) await logWindow($, m, limit, reminders)
  }
}
/** Reads the limits once, as at a session's start. */
export async function sampleUsage($: EngineInterface): Promise<void> {
  try {
    await takeUsage($, (await $.session.usage()).rateLimits)
  } catch {
    // Off a subscription there are no windows to read.
  }
}

/** The usage meters: fed by every measure of the session. */
export function registerUsage(on: Parameters<Register>[0]): void {
  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits') || !(await read($, usage))) {
      await takeUsage($, e.rateLimits).catch(error => $.ui.log(`knobs: usage not logged: ${String(error)}`))
    }
    return next(e)
  })
}
