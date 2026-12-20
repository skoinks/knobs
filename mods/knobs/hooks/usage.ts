// Pure: usage history and pace for the weekly and 5-hour windows. No `$`, so tests call it directly.

import type { UsageHistory, UsageView, UsageWeek } from '../types'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
export const WEEK_MS = 7 * 24 * HOUR

/** A limit window: its length, how many past windows are kept, how often a reading is kept, and its chart's divisions. */
export type Span = {
  name: string
  ms: number
  keep: number
  /** A reading is kept when this much time passed or the percentage moved READING_STEP since the last. */
  gap: number
  /** How far before the first or after the last reading a past window still answers. */
  slack: number
  /** Chart divisions, and the units `day` counts: days of a week, hours of a 5-hour window. */
  units: number
}

export const WEEK: Span = { name: 'weekly', ms: WEEK_MS, keep: 8, gap: HOUR, slack: 12 * HOUR, units: 7 }
export const FIVE_HOURS: Span = { name: '5-hour', ms: 5 * HOUR, keep: 40, gap: 5 * MINUTE, slack: 30 * MINUTE, units: 5 }

const READING_STEP = 1

export const EMPTY: UsageHistory = { weeks: [], reminded: {} }

/** A window's key: its reset time to the hour, so a reset time that drifts by seconds stays one window. */
export function windowKey(resetsAt: string): string {
  const t = Date.parse(resetsAt)
  return Number.isNaN(t) ? resetsAt : new Date(Math.round(t / HOUR) * HOUR).toISOString()
}

/** Adds one reading of a window, keeping a few per `gap` at most and the last `keep` windows. */
export function record(h: UsageHistory, now: number, pct: number, resetsAt: string, span: Span = WEEK): UsageHistory {
  const weeks = h.weeks.filter(w => w.resetsAt !== resetsAt)
  const week: UsageWeek = h.weeks.find(w => w.resetsAt === resetsAt) ?? { resetsAt, readings: [] }
  const last = week.readings.at(-1)
  const keep = !last || now - last.t >= span.gap || Math.abs(pct - last.pct) >= READING_STEP
  const readings = keep ? [...week.readings, { t: now, pct }] : week.readings
  const all = [...weeks, { resetsAt, readings }].sort((a, b) => Date.parse(a.resetsAt) - Date.parse(b.resetsAt))
  const keptKeys = new Set(all.slice(-span.keep).map(w => w.resetsAt))
  const reminded = Object.fromEntries(Object.entries(h.reminded).filter(([k]) => keptKeys.has(k)))
  return { weeks: all.slice(-span.keep), reminded }
}

/** A window's percentage at a fraction of its way through, from its readings. */
export function pctAt(week: UsageWeek, fraction: number, span: Span = WEEK): number | undefined {
  const start = Date.parse(week.resetsAt) - span.ms
  const at = start + fraction * span.ms
  const r = week.readings
  if (r.length === 0 || at < r[0]!.t - span.slack || at > r.at(-1)!.t + span.slack) return undefined
  if (at <= r[0]!.t) return r[0]!.pct
  for (let i = 1; i < r.length; i++) {
    const a = r[i - 1]!
    const b = r[i]!
    if (at <= b.t) return a.pct + ((b.pct - a.pct) * (at - a.t)) / Math.max(1, b.t - a.t)
  }
  return r.at(-1)!.pct
}

/** Where this window stands against an even pace and your past windows. */
export function view(h: UsageHistory, now: number, pct: number, resetsAt: string, span: Span = WEEK): UsageView {
  const start = Date.parse(resetsAt) - span.ms
  const fraction = Math.min(1, Math.max(0, (now - start) / span.ms))
  const past = h.weeks.filter(w => Date.parse(w.resetsAt) < Date.parse(resetsAt))
  const usuals = past.map(w => pctAt(w, fraction, span)).filter((v): v is number => v !== undefined)
  const usual = usuals.length ? Math.round(usuals.reduce((a, b) => a + b, 0) / usuals.length) : undefined
  const left = Math.max(0, Date.parse(resetsAt) - now)
  return {
    pct,
    resetsAt,
    day: Math.min(span.units, Math.floor(fraction * span.units) + 1),
    hoursLeft: Math.round(left / HOUR),
    minutesLeft: Math.round(left / MINUTE),
    even: Math.round(fraction * 100),
    usual,
    weeksKnown: usuals.length,
  }
}

export type Reminder = { key: 'under' | 'ahead'; text: string }

/** A reminder this view calls for, if any: unused limit near the reset, or a pace well ahead of usual. */
export function reminderFor(v: UsageView): Reminder | undefined {
  const expected = v.usual ?? v.even
  const unused = Math.round(100 - v.pct)
  if (v.hoursLeft <= 36 && unused >= 30) {
    const left = v.hoursLeft >= 24 ? 'About a day' : `${v.hoursLeft} hours`
    return {
      key: 'under',
      text: `${left} left on your weekly limit and ${unused}% of it is unused. A good time for the work you have been holding off.`,
    }
  }
  if (v.pct >= 50 && v.pct >= expected + 20) {
    return {
      key: 'ahead',
      text: `You are ahead of your ${v.usual !== undefined ? 'usual' : 'even'} pace: ${Math.round(v.pct)}% of the weekly limit used on day ${v.day} of 7.`,
    }
  }
  return undefined
}

/** A 5-hour reminder: only a pace well ahead, since an unused 5-hour window is normal. */
export function fiveReminderFor(v: UsageView): Reminder | undefined {
  const expected = v.usual ?? v.even
  if (v.pct < 50 || v.pct < expected + 20) return undefined
  return {
    key: 'ahead',
    text: `You are ahead of your ${v.usual !== undefined ? 'usual' : 'even'} pace: ${Math.round(v.pct)}% of the 5-hour limit used with ${leftText(v.minutesLeft)} left.`,
  }
}

function leftText(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`
}

/** One line for the pane. */
export function describe(v: UsageView): string {
  const ref = v.usual !== undefined ? `usually ${v.usual}% by now` : `even pace ${v.even}%`
  return `${Math.round(v.pct)}% of the weekly limit used, day ${v.day} of 7 (${ref}).`
}

/** One line for the pane's 5-hour meter. */
export function describeFive(v: UsageView): string {
  const ref = v.usual !== undefined ? `usually ${v.usual}% by now` : `even pace ${v.even}%`
  return `${Math.round(v.pct)}% of the 5-hour limit used, ${leftText(v.minutesLeft)} left (${ref}).`
}

type Area = { x: number; y: number; width: number; height: number }

/** The chart's lines inside one area: day divisions, an even pace, your usual window and this window. */
function chartParts(h: UsageHistory, resetsAt: string, span: Span, area: Area, pad: number): string[] {
  const x = (f: number) => area.x + pad + f * (area.width - 2 * pad)
  const y = (p: number) => area.y + area.height - pad - (Math.min(100, p) / 100) * (area.height - 2 * pad)
  const start = Date.parse(resetsAt) - span.ms
  const week = h.weeks.find(w => w.resetsAt === resetsAt)
  const past = h.weeks.filter(w => Date.parse(w.resetsAt) < Date.parse(resetsAt))
  const parts: string[] = []
  for (let d = 1; d < span.units; d++) {
    const at = x(d / span.units)
    parts.push(`<line x1="${at}" y1="${area.y + pad}" x2="${at}" y2="${area.y + area.height - pad}" stroke="#8a8a8a" stroke-opacity="0.15"/>`)
  }
  parts.push(`<line x1="${x(0)}" y1="${y(0)}" x2="${x(1)}" y2="${y(100)}" stroke="#8a8a8a" stroke-opacity="0.5" stroke-dasharray="3 3"/>`)
  if (past.length) {
    const pts: string[] = []
    for (let i = 0; i <= 28; i++) {
      const vals = past.map(w => pctAt(w, i / 28, span)).filter((v): v is number => v !== undefined)
      if (vals.length) pts.push(`${x(i / 28).toFixed(1)},${y(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)}`)
    }
    if (pts.length > 1) parts.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="#8a8a8a" stroke-width="2"/>`)
  }
  if (week?.readings.length) {
    const pts = week.readings.map(r => `${x((r.t - start) / span.ms).toFixed(1)},${y(r.pct).toFixed(1)}`)
    parts.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="#5b8fd1" stroke-width="2.5"/>`)
    const lastPt = pts.at(-1)!.split(',')
    parts.push(`<circle cx="${lastPt[0]}" cy="${lastPt[1]}" r="3.5" fill="#5b8fd1"/>`)
  }
  return parts
}

/** A small chart: this window's readings, your usual window and an even pace, as SVG. */
export function chart(h: UsageHistory, resetsAt: string, span: Span = WEEK, width = 320, height = 90): string {
  const parts = chartParts(h, resetsAt, span, { x: 0, y: 0, width, height }, 6)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`
}

export const BAND_PANEL = { width: 260, height: 58, gap: 28 }

/** The short heading over a band chart: name, percentage, where the window is, and the pace to compare with. */
export function bandHeading(v: UsageView, span: Span): { name: string; pct: string; rest: string } {
  const where = span === WEEK ? `day ${v.day} of 7` : `${leftText(v.minutesLeft)} left`
  const ref = v.usual !== undefined ? `usual ${v.usual}%` : `even ${v.even}%`
  return { name: span === WEEK ? 'Weekly' : '5-hour', pct: `${Math.round(v.pct)}%`, rest: `${where} \u00b7 ${ref}` }
}

/** One window's panel for the band above the message box: a heading line and the chart under it. */
export function bandPanel(h: UsageHistory, v: UsageView, span: Span): string {
  const { width, height } = BAND_PANEL
  const head = bandHeading(v, span)
  const text =
    `<text x="2" y="11" font-size="11" fill="#8a8a8a">${head.name} ` +
    `<tspan fill="#5b8fd1" font-weight="600">${head.pct}</tspan> \u00b7 ${head.rest}</text>`
  return [text, ...chartParts(h, v.resetsAt, span, { x: 0, y: 14, width, height: height - 14 }, 3)].join('')
}

/** The band's picture: each window's panel side by side. */
export function bandChart(panels: readonly string[]): { source: string; width: number; height: number } {
  const { width, height, gap } = BAND_PANEL
  const total = panels.length * width + Math.max(0, panels.length - 1) * gap
  const body = panels.map((p, i) => `<g transform="translate(${i * (width + gap)},0)">${p}</g>`).join('')
  return {
    source: `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="${height}" viewBox="0 0 ${total} ${height}" font-family="sans-serif">${body}</svg>`,
    width: total,
    height,
  }
}
