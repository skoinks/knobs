export type BoxStyle = 'app' | 'plain' | 'box' | 'outline' | 'accent'

export type Readability = {
  /** Body text size in points, or 'app' for the app's own. */
  size: 'app' | '12' | '13' | '14' | '16' | '17' | '18' | '20' | '22'
  spacing: 'app' | 'tight' | 'comfortable' | 'roomy' | 'airy'
  font: 'app' | 'serif' | 'mono' | 'cursive'
  weight: 'app' | 'medium' | 'semibold' | 'bold'
  letters: 'app' | 'tighter' | 'wide' | 'wider' | 'widest'
  /** The person's own messages. */
  mine: BoxStyle
  /** Claude's replies. */
  replies: Exclude<BoxStyle, 'plain'>
  toolColor: 'app' | 'accent' | 'gray' | 'blue' | 'teal' | 'green' | 'lime' | 'amber' | 'orange' | 'red' | 'pink' | 'purple'
  toolBrightness: 'dimmer' | 'app' | 'brighter' | 'brightest'
  toolFont: 'app' | 'sans' | 'serif' | 'code'
  /** app: every call; hide: failed calls only; off: none. The full transcript (ctrl+o) shows all. */
  toolShow: 'app' | 'hide' | 'off'
  /** Times on messages: off, Claude's replies, yours, or both. */
  timestamps: 'off' | 'claude' | 'mine' | 'both'
  stampFont: 'app' | 'mono' | 'italic'
  /** app: dimmed; bright: full text color. */
  /** Output tokens of each reply, under it. */
  tokens: 'off' | 'on'
  /** How many files each reply edited or wrote, under it. */
  files: 'off' | 'on'
  /** fold: long blocks show their first lines; collapse: one line; either opens with a button. */
  codeShow: 'app' | 'fold' | 'collapse'
  stampColor: 'app' | 'bright' | 'accent' | 'gray' | 'blue' | 'teal' | 'green' | 'lime' | 'amber' | 'orange' | 'red' | 'pink' | 'purple'
}

export type Palette = 'app' | 'graphite' | 'slate' | 'paper' | 'sage' | 'mauve' | 'ink'

export type Accent = 'app' | 'blue' | 'teal' | 'green' | 'amber' | 'orange' | 'red' | 'pink' | 'purple' | 'gray'

export type Colors = {
  /** The grays: page, panels and text. */
  palette: Palette
  /** Links, buttons and highlights; app keeps the primary theme's own. */
  accent: Accent
  contrast: 'normal' | 'more'
}

export type GraphSettings = {
  on: boolean
  colors: 'standard' | 'soft' | 'vivid' | 'cool' | 'warm' | 'gray'
}

export type Alerts = {
  /** on: a sound for each alert; away: only while the window is not focused, where the app reports focus. */
  mode: 'on' | 'away' | 'off'
  /** taps: the subtle set; wood: the louder set. */
  set: 'taps' | 'wood'
  /** Percent of the clip's own loudness. */
  volume: '10' | '25' | '50' | '75' | '100'
  /** all: also subagents; turns: finished, failed and needs input; input: needs input only. */
  when: 'all' | 'turns' | 'input'
}

/** reminders: what a reminder shows; graphFor: seconds the usage graph stays above the message box. */
export type UsageSettings = {
  reminders: 'off' | 'message' | 'graph' | 'both'
  graphFor: '5' | '10' | '15' | '30' | 'always'
}

/** A window's lines as points of (fraction of the window, percent): this window and your usual one. */
export type Series = { units: number; current: [number, number][]; usual: [number, number][] }

/** A window's latest view, its pane chart, and its lines for the band to draw at its own width. */
export type UsageShown = { view: UsageView; chart: string; series: Series; isWeek: boolean }

export type KnobSettings = {
  graph: GraphSettings
  alerts: Alerts
  /** Where /knobs-export writes; empty is claude-exports in the project. */
  export: { folder: string }
  usage: UsageSettings
  readability: Readability
  colors: Colors
}

export type Match = {
  /** The row to scroll to: a message id, or a tool call's id. */
  target: string
  /** The message holding a tool call, tried when the call's own row is folded away. */
  message?: string
  who: 'You' | 'Claude' | 'Tool'
  /** A tool's name, for tool matches. */
  tool?: string
  /** The text around the match, one line. */
  snippet: string
}

export type FindState = {
  /** Whether the find bar shows above the message box. */
  open: boolean
  query: string
  matches: Match[]
  index: number
  /** Why the last jump did not move. */
  note?: string
}

export type UsageWeek = {
  /** When this window resets: its key. */
  resetsAt: string
  readings: { t: number; pct: number }[]
}

export type UsageHistory = {
  weeks: UsageWeek[]
  /** Reminders already shown, by window. */
  reminded: Record<string, string[]>
}

export type UsageView = {
  pct: number
  resetsAt: string
  /** Which day of the week, or hour of the 5-hour window, it is: 1 at the start. */
  day: number
  hoursLeft: number
  minutesLeft: number
  /** Where an even pace would be now. */
  even: number
  /** Your past windows' average at this point, once there is one. */
  usual?: number
  weeksKnown: number
}

export type AgentStatus = 'running' | 'completed' | 'failed' | 'stopped'

export type AgentRow = {
  id: string
  parentId?: string
  type: string
  description: string
  prompt: string
  model?: string
  status: AgentStatus
  startedAt: number
  endedAt?: number
  /** Tool running now, if any. */
  tool?: string
  /** Last tool used, with a short argument. */
  lastTool?: string
  toolCount: number
  tokens?: number
}

declare module 'claude-code' {
  interface PluginState {
    knobs: {
      settings: Shaped<KnobSettings>
      agents: Shaped<AgentRow[]>
      tick: number
      find: Shaped<FindState>
      usage: Shaped<UsageShown | null>
      usageFive: Shaped<UsageShown | null>
      /** When the usage graph above the message box hides: 0 hidden, -1 until hidden by hand. */
      usageBand: number
      stampFound: StateFamily<number>
      codeOpen: StateFamily<boolean>
      /** Which sound the pane's play button plays next. */
      nextSound: number
    }
  }
}
