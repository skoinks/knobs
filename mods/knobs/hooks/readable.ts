import type { ThemeMessageRule, ThemeSetArgs, ThemeStyle } from 'claude-code'

import type { Alerts, BoxStyle, Colors, KnobSettings, Readability, UsageSettings } from '../types'
import { oklch } from './color'
import { paletteColors } from './palettes'

export const DEFAULTS: KnobSettings = {
  graph: { on: true, colors: 'standard' },
  alerts: { mode: 'on', set: 'taps', volume: '50', when: 'all' },
  export: { folder: '' },
  usage: { reminders: 'both', graphFor: '10' },
  readability: {
    size: 'app',
    spacing: 'comfortable',
    font: 'app',
    weight: 'app',
    letters: 'app',
    mine: 'accent',
    replies: 'box',
    toolColor: 'app',
    toolBrightness: 'app',
    toolFont: 'app',
    toolShow: 'app',
    timestamps: 'off',
    stampFont: 'app',
    stampColor: 'app',
    tokens: 'off',
    files: 'off',
    codeShow: 'app',
  },
  colors: { palette: 'app', accent: 'app', contrast: 'normal' },
}

// The app's own transcript text: 15 pt on 21 pt lines, weight 400, no letter spacing.
const APP_SIZE = 15
const LINE = { tight: 1.25, comfortable: 1.55, roomy: 1.75, airy: 2 } as const
const LETTERS = { tighter: -0.3, wide: 0.3, wider: 0.6, widest: 1 } as const
const HUES = { blue: 250, teal: 195, green: 150, lime: 125, amber: 80, orange: 55, red: 25, pink: 350, purple: 305 } as const
// Lightness per brightness step, tuned for dark mode. A color under 3:1 on its background
// (these in light mode) draws in the app's own color instead.
const TOOL_LIGHT = { dimmer: 0.6, app: 0.72, brighter: 0.82, brightest: 0.91 } as const
// With the app's own color, brightness steps through the theme's text shades, which follow light and dark.
const TOOL_SHADE = { dimmer: 'text-secondary', brighter: 'text-primary', brightest: '#f6f6f6' } as const

/** A tool row's text color for its color and brightness, or undefined for the app's own. */
export function toolColor(r: Pick<Readability, 'toolColor' | 'toolBrightness'>): NonNullable<ThemeStyle['ToolUse']>['color'] {
  const b = r.toolBrightness
  if (r.toolColor === 'app') return b === 'app' ? undefined : TOOL_SHADE[b]
  if (r.toolColor === 'accent') return 'text-accent'
  const L = TOOL_LIGHT[b]
  if (r.toolColor === 'gray') return oklch(L, 0, 0)
  return oklch(L, b === 'brightest' ? 0.07 : 0.11, HUES[r.toolColor])
}

/** How a message's time is drawn: its font and color as Text props. */
export function stampLook(r: Pick<Readability, 'stampFont' | 'stampColor'>): {
  color?: string
  dimColor?: boolean
  mono?: boolean
  italic?: boolean
} {
  const c = r.stampColor
  const color =
    c === 'app'
      ? undefined
      : c === 'bright'
        ? 'text-primary'
        : c === 'accent'
          ? 'text-accent'
          : c === 'gray'
            ? oklch(0.72, 0, 0)
            : oklch(0.72, 0.11, HUES[c])
  return {
    ...(color ? { color } : { dimColor: true }),
    ...(r.stampFont === 'mono' ? { mono: true } : {}),
    ...(r.stampFont === 'italic' ? { italic: true } : {}),
  }
}

const PAD = { paddingX: 14, paddingY: 10 } as const
const BOXES: Record<Exclude<BoxStyle, 'app'>, ThemeMessageRule> = {
  plain: { backgroundColor: 'transparent', borderWidth: 0, ...PAD },
  box: { backgroundColor: 'surface-1', borderColor: 'border', borderWidth: 1, radius: 10, ...PAD },
  outline: { backgroundColor: 'transparent', borderColor: 'border-strong', borderWidth: 1, radius: 10, ...PAD },
  accent: { backgroundColor: 'bg-accent', borderColor: 'border-accent', borderWidth: 1, radius: 10, ...PAD },
}

function pickFrom<T extends object>(got: Partial<T>, fallback: T, allowed: { [K in keyof T]: readonly T[K][] }): T {
  const out = { ...fallback }
  for (const key of Object.keys(allowed) as (keyof T)[]) {
    if ((allowed[key] as readonly unknown[]).includes(got[key])) out[key] = got[key] as T[typeof key]
  }
  return out
}

type Stored = Partial<{ [K in keyof KnobSettings]: Partial<KnobSettings[K]> }>

/** Fills in anything a stored copy lacks or holds wrongly. */
export function withDefaults(stored: unknown): KnobSettings {
  const got = (stored ?? {}) as Stored
  // Sounds were an on/off switch, then a picker beside notifications.
  const alerts: Record<string, unknown> = { ...got.alerts }
  if (alerts.mode === undefined && 'sound' in alerts) {
    alerts.mode = alerts.sound === true || alerts.sound === 'always' ? 'on' : alerts.sound === 'away' ? 'away' : 'off'
  }
  // Reminders were an on/off switch.
  const usage: Record<string, unknown> = { ...got.usage }
  if (typeof usage.reminders === 'boolean') usage.reminders = usage.reminders ? 'both' : 'off'
  return {
    alerts: pickFrom(alerts as Partial<Alerts>, DEFAULTS.alerts, {
      mode: ['on', 'away', 'off'],
      set: ['taps', 'wood'],
      volume: ['10', '25', '50', '75', '100'],
      when: ['all', 'turns', 'input'],
    }),
    export: { folder: typeof got.export?.folder === 'string' ? got.export.folder.trim() : DEFAULTS.export.folder },
    usage: pickFrom(usage as Partial<UsageSettings>, DEFAULTS.usage, {
      reminders: ['off', 'message', 'graph', 'both'],
      graphFor: ['5', '10', '15', '30', 'always'],
    }),
    graph: pickFrom(got.graph ?? {}, DEFAULTS.graph, {
      on: [true, false],
      colors: ['standard', 'soft', 'vivid', 'cool', 'warm', 'gray'],
    }),
    readability: pickFrom(got.readability ?? {}, DEFAULTS.readability, {
      size: ['app', '12', '13', '14', '16', '17', '18', '20', '22'],
      spacing: ['app', 'tight', 'comfortable', 'roomy', 'airy'],
      font: ['app', 'serif', 'mono', 'cursive'],
      weight: ['app', 'medium', 'semibold', 'bold'],
      letters: ['app', 'tighter', 'wide', 'wider', 'widest'],
      mine: ['app', 'plain', 'box', 'outline', 'accent'],
      replies: ['app', 'box', 'outline', 'accent'],
      toolColor: ['app', 'accent', 'gray', 'blue', 'teal', 'green', 'lime', 'amber', 'orange', 'red', 'pink', 'purple'],
      toolBrightness: ['dimmer', 'app', 'brighter', 'brightest'],
      toolFont: ['app', 'sans', 'serif', 'code'],
      toolShow: ['app', 'hide', 'off'],
      timestamps: ['off', 'claude', 'mine', 'both'],
      stampFont: ['app', 'mono', 'italic'],
      tokens: ['off', 'on'],
      files: ['off', 'on'],
      codeShow: ['app', 'fold', 'collapse'],
      stampColor: ['app', 'bright', 'accent', 'gray', 'blue', 'teal', 'green', 'lime', 'amber', 'orange', 'red', 'pink', 'purple'],
    }),
    colors: pickFrom(got.colors ?? {}, DEFAULTS.colors, {
      palette: ['app', 'graphite', 'slate', 'paper', 'sage', 'mauve', 'ink'],
      accent: ['app', 'blue', 'teal', 'green', 'amber', 'orange', 'red', 'pink', 'purple', 'gray'],
      contrast: ['normal', 'more'],
    }),
  }
}

/** The message style for these settings, or undefined when nothing changes. */
export function buildStyle(r: Readability): ThemeStyle | undefined {
  const style: { -readonly [K in keyof ThemeStyle]: ThemeStyle[K] } = {}

  const size = r.size === 'app' ? undefined : Number(r.size)
  const text: NonNullable<ThemeStyle['Text']> = {
    ...(size ? { fontSize: size } : {}),
    ...(r.spacing !== 'app' ? { lineHeight: Math.max(12, Math.round((size ?? APP_SIZE) * LINE[r.spacing])) } : {}),
    ...(r.weight !== 'app' ? { fontWeight: r.weight } : {}),
    ...(r.font !== 'app' ? { fontFamily: [r.font] as const } : {}),
    ...(r.letters !== 'app' ? { letterSpacing: LETTERS[r.letters] } : {}),
  }
  if (Object.keys(text).length) style.Text = text

  if (r.mine !== 'app') style.UserMessage = BOXES[r.mine]
  if (r.replies !== 'app') style.AssistantMessage = BOXES[r.replies]

  const tool: NonNullable<ThemeStyle['ToolUse']> = {
    ...(toolColor(r) ? { color: toolColor(r) } : {}),
    ...(r.toolFont !== 'app' ? { fontFamily: [r.toolFont] as const } : {}),
  }
  if (Object.keys(tool).length) style.ToolUse = tool

  return Object.keys(style).length ? style : undefined
}

/** The theme's colors, without the message style. */
export function buildLook(c: Colors): Omit<ThemeSetArgs, 'style'> {
  const colors = paletteColors(c.palette, c.accent, c.contrast)
  return {
    ...(colors ? { colors } : {}),
  }
}

/** The whole theme for these settings, or undefined when it leaves the app's look alone. */
export function buildTheme(s: KnobSettings): ThemeSetArgs | undefined {
  const style = buildStyle(s.readability)
  const theme: ThemeSetArgs = { ...buildLook(s.colors), ...(style ? { style } : {}) }
  return Object.keys(theme).length ? theme : undefined
}

type ToolRow = { isRunning: boolean; isErrored: boolean; isInterrupted: boolean; isExpanded?: boolean }
type ToolRun = { isActive: boolean; isExpanded: boolean; isCallsOnly?: boolean }

/** Whether a tool call's row is hidden. The full transcript (ctrl+o) always shows it; Failed only keeps failures. */
export function hidesCall(show: Readability['toolShow'], row: ToolRow): boolean {
  if (show === 'app' || row.isExpanded) return false
  if (show === 'hide' && (row.isErrored || row.isInterrupted)) return false
  return true
}

/** Whether a folded run of calls ("Read 3 files") is hidden; with Failed only, a run holding a failure shows. */
export function hidesGroup(show: Readability['toolShow'], group: ToolRun): boolean {
  if (show === 'app' || group.isExpanded) return false
  return !(show === 'hide' && group.isCallsOnly === false)
}
