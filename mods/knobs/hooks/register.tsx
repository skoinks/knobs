import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderElement, Timer } from 'claude-code'

import type { KnobSettings } from '../types'
import { registerAgents, sync } from './agents'
import { KINDS, alert, preview } from './alerts'
import { PANE, openKnobs } from './pane'
import { registerFind } from './find'
import { registerMessages, startStamps } from './messages'
import { registerExport } from './exporter'
import { DEFAULTS, buildTheme, withDefaults } from './readable'
import { registerToolRows } from './toolhooks'
import { describe, describeFive } from './usage'
import { registerUsage, sampleUsage } from './usagehooks'
import type { UsageShown } from '../types'

// Each file that reads settings declares this atom; bump the shape in all of them when KnobSettings changes.
const settings = atom({ plugin: 'knobs', key: 'settings' } as const, DEFAULTS, { shape: 'settings-16' })
const nextSound = atom({ plugin: 'knobs', key: 'nextSound' } as const, 0)
const usage = atom({ plugin: 'knobs', key: 'usage' } as const, null as UsageShown | null, { shape: 'usage-4' })
const usageFive = atom({ plugin: 'knobs', key: 'usageFive' } as const, null as UsageShown | null, { shape: 'usage-4' })

const STORE_KEY = 'settings'

// Whether this session's theme is ours, so going back to defaults never clears another mod's.
let themed = false
// Every open session checks the shared store this often and follows changes made in another.
const FOLLOW_MS = 2000
let follower: Timer | undefined
// The settings this session last read from or wrote to the store, as JSON.
let seen = ''
// Saves still on their way to the store: following waits for them, so it never reads back an older value.
let saving = 0
let following = false
// Text typed into a field, kept here so a redraw of the pane does not put the saved value back.
const drafts = new Map<string, string>()

type Section = keyof KnobSettings
type Option = { value: string; label: string }
type Row = {
  section: Section
  key: string
  label: string
  options: Option[]
  /** A text field in place of a picker, with this placeholder. */
  input?: string
  /** A button in place of a picker, with this label. */
  button?: string
  shown?: (s: KnobSettings) => boolean
}
type Group = { head?: string; note?: string; rows: Row[] }

const ON_OFF: Option[] = [
  { value: 'on', label: 'On' },
  { value: 'off', label: 'Off' },
]

const opts = (...pairs: [string, string][]): Option[] => pairs.map(([value, label]) => ({ value, label }))
const DEFAULT: [string, string] = ['app', 'Default']

// Claude's replies show a line of time, token count and file changes under them.
const hasReplyInfo = (s: KnobSettings): boolean =>
  s.readability.timestamps === 'claude' ||
  s.readability.timestamps === 'both' ||
  s.readability.tokens === 'on' ||
  s.readability.files === 'on'

const BOX_STYLES: [string, string][] = [
  ['box', 'Filled box'],
  ['outline', 'Outline'],
  ['accent', 'Accent tint'],
]

const PAGE: { head: string; note: string; groups: Group[]; info?: 'usage' }[] = [
  {
    head: 'Theme',
    note: "Changes Claude's color palette.",
    groups: [
      {
        rows: [
          {
            section: 'colors',
            key: 'palette',
            label: 'Primary',
            options: opts(
              ['app', 'Claude (Default)'],
              ['graphite', 'Graphite'],
              ['slate', 'Slate'],
              ['paper', 'Paper'],
              ['sage', 'Sage'],
              ['mauve', 'Mauve'],
              ['ink', 'Ink, high contrast'],
            ),
          },
          {
            section: 'colors',
            key: 'accent',
            label: 'Accent',
            options: opts(
              ['app', 'Default'],
              ['blue', 'Blue'],
              ['teal', 'Teal'],
              ['green', 'Green'],
              ['amber', 'Amber'],
              ['orange', 'Orange'],
              ['red', 'Red'],
              ['pink', 'Pink'],
              ['purple', 'Purple'],
              ['gray', 'Gray'],
            ),
          },
          {
            section: 'colors',
            key: 'contrast',
            label: 'Contrast',
            options: opts(['normal', 'Normal'], ['more', 'More']),
            shown: s => s.colors.palette !== 'app' || s.colors.accent !== 'app',
          },
        ],
      },
    ],
  },
  {
    head: 'Readability',
    note: 'Restyles the chat transcript.',
    groups: [
      {
        head: 'Text',
        note: "Font Default is the font picked in Claude's own Settings.",
        rows: [
          {
            section: 'readability',
            key: 'size',
            label: 'Size',
            options: opts(
              ...['12', '13', '14'].map(n => [n, n] as [string, string]),
              ['app', '15 (Default)'],
              ...['16', '17', '18', '20', '22'].map(n => [n, n] as [string, string]),
            ),
          },
          {
            section: 'readability',
            key: 'spacing',
            label: 'Line spacing',
            options: opts(['tight', 'Tight'], ['app', 'Default'], ['comfortable', 'Comfortable'], ['roomy', 'Roomy'], ['airy', 'Airy']),
          },
          {
            section: 'readability',
            key: 'font',
            label: 'Font',
            options: opts(['app', 'Default'], ['serif', 'Serif'], ['mono', 'Monospace'], ['cursive', 'Handwriting']),
          },
          {
            section: 'readability',
            key: 'weight',
            label: 'Weight',
            options: opts(['app', 'Regular (Default)'], ['medium', 'Medium'], ['semibold', 'Semibold'], ['bold', 'Bold']),
          },
          {
            section: 'readability',
            key: 'letters',
            label: 'Letter spacing',
            options: opts(['tighter', 'Tighter'], ['app', 'Default'], ['wide', 'Wide'], ['wider', 'Wider'], ['widest', 'Widest']),
          },
        ],
      },
      {
        head: 'Messages',
        rows: [
          {
            section: 'readability',
            key: 'timestamps',
            label: 'Timestamps',
            options: opts(['off', 'Off (Default)'], ['claude', "On Claude's messages"], ['mine', 'On my messages'], ['both', 'On both']),
          },
          {
            section: 'readability',
            key: 'tokens',
            label: 'Token counts',
            options: opts(['off', 'Off (Default)'], ['on', "On Claude's replies"]),
          },
          {
            section: 'readability',
            key: 'files',
            label: 'File changes',
            options: opts(['off', 'Off (Default)'], ['on', "On Claude's replies"]),
          },
          {
            section: 'readability',
            key: 'stampFont',
            label: 'Reply info font',
            options: opts(['app', 'Default'], ['mono', 'Mono'], ['italic', 'Italic']),
            shown: hasReplyInfo,
          },
          {
            section: 'readability',
            key: 'stampColor',
            label: 'Reply info color',
            options: opts(
              ['app', 'Dimmed (Default)'],
              ['bright', 'Text color'],
              ['accent', 'Accent'],
              ['gray', 'Gray'],
              ['blue', 'Blue'],
              ['teal', 'Teal'],
              ['green', 'Green'],
              ['lime', 'Lime'],
              ['amber', 'Amber'],
              ['orange', 'Orange'],
              ['red', 'Red'],
              ['pink', 'Pink'],
              ['purple', 'Purple'],
            ),
            shown: hasReplyInfo,
          },
        ],
      },
      {
        head: 'Message Boxes',
        rows: [
          {
            section: 'readability',
            key: 'mine',
            label: 'My messages',
            options: opts(DEFAULT, ['plain', 'No bubble'], ...BOX_STYLES),
          },
          {
            section: 'readability',
            key: 'replies',
            label: "Claude's replies",
            options: opts(DEFAULT, ...BOX_STYLES),
          },
        ],
      },
      {
        head: 'Code blocks',
        rows: [
          {
            section: 'readability',
            key: 'codeShow',
            label: 'Show',
            options: opts(['app', 'All (Default)'], ['fold', 'Long ones folded'], ['collapse', 'Collapsed to one line']),
          },
        ],
      },
      {
        head: 'Tool rows',
        rows: [
          {
            section: 'readability',
            key: 'toolShow',
            label: 'Show',
            options: opts(['app', 'All (Default)'], ['hide', 'Failed only'], ['off', 'Off']),
          },
          {
            section: 'readability',
            key: 'toolColor',
            label: 'Color',
            options: opts(
              DEFAULT,
              ['accent', 'Accent'],
              ['gray', 'Gray'],
              ['blue', 'Blue'],
              ['teal', 'Teal'],
              ['green', 'Green'],
              ['lime', 'Lime'],
              ['amber', 'Amber'],
              ['orange', 'Orange'],
              ['red', 'Red'],
              ['pink', 'Pink'],
              ['purple', 'Purple'],
            ),
          },
          {
            section: 'readability',
            key: 'toolBrightness',
            label: 'Brightness',
            options: opts(['dimmer', 'Dimmer'], DEFAULT, ['brighter', 'Brighter'], ['brightest', 'Brightest']),
            shown: s => s.readability.toolColor !== 'accent',
          },
          {
            section: 'readability',
            key: 'toolFont',
            label: 'Font',
            options: opts(DEFAULT, ['sans', 'Sans'], ['serif', 'Serif'], ['code', 'Code']),
          },
        ],
      },
    ],
  },
  {
    head: 'Subagent Graph',
    note: "Shows this session's subagents as branches above the message box.",
    groups: [
      {
        rows: [
          { section: 'graph', key: 'on', label: 'Graph', options: ON_OFF },
          {
            section: 'graph',
            key: 'colors',
            label: 'Colors',
            options: opts(
              ['standard', 'Standard'],
              ['soft', 'Soft'],
              ['vivid', 'Vivid'],
              ['cool', 'Cool'],
              ['warm', 'Warm'],
              ['gray', 'Gray'],
            ),
            shown: s => s.graph.on,
          },
        ],
      },
    ],
  },
  {
    head: 'Alerts',
    note: 'A soft sound when Claude finishes, needs your input, or a subagent ends.',
    groups: [
      {
        rows: [
          {
            section: 'alerts',
            key: 'mode',
            label: 'Sounds',
            options: opts(['on', 'On (Default)'], ['away', 'Only when away'], ['off', 'Off']),
          },
          {
            section: 'alerts',
            key: 'set',
            label: 'Sound set',
            options: opts(['taps', 'Subtle (Default)'], ['wood', 'Louder']),
            shown: s => s.alerts.mode !== 'off',
          },
          {
            section: 'alerts',
            key: 'volume',
            label: 'Volume',
            options: opts(['10', '10%'], ['25', '25%'], ['50', '50%'], ['75', '75%'], ['100', '100%']),
            shown: s => s.alerts.mode !== 'off',
          },
          {
            section: 'alerts',
            key: 'when',
            label: 'Alert for',
            options: opts(
              ['all', 'Everything'],
              ['turns', 'Finished, failed, needs input'],
              ['input', 'Needs input only'],
            ),
            shown: s => s.alerts.mode !== 'off',
          },
          { section: 'alerts', key: 'test', label: 'Test', options: [], button: 'Play', shown: s => s.alerts.mode !== 'off' },
        ],
      },
    ],
  },
  {
    head: 'Usage',
    note: 'Your weekly usage, and 5-hour usage on plans with that limit, against an even pace and your usual window. Right-click the chat for Usage graph to show it above the message box.',
    info: 'usage',
    groups: [
      {
        rows: [
          {
            section: 'usage',
            key: 'reminders',
            label: 'Reminders',
            options: opts(['both', 'Message and graph'], ['message', 'Message'], ['graph', 'Graph'], ['off', 'Off']),
          },
          {
            section: 'usage',
            key: 'graphFor',
            label: 'Graph shown for',
            options: opts(['5', '5 seconds'], ['10', '10 seconds'], ['15', '15 seconds'], ['30', '30 seconds'], ['always', 'Until hidden']),
          },
        ],
      },
    ],
  },
  {
    head: 'Export',
    note: '/knobs-export saves the session you type it in as Markdown. /knobs-export <folder> saves it somewhere else once.',
    groups: [
      {
        rows: [{ section: 'export', key: 'folder', label: 'Folder', options: [], input: 'claude-exports, in the project' }],
      },
    ],
  },
]

function valueOf(s: KnobSettings, row: Row): string {
  const v = (s[row.section] as Record<string, unknown>)[row.key]
  return typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v)
}

async function apply($: EngineInterface, s: KnobSettings): Promise<void> {
  const theme = buildTheme(s)
  try {
    if (theme) {
      await $.theme.set(theme)
      themed = true
    } else if (themed) {
      await $.theme.clear()
      themed = false
    }
  } catch (error) {
    $.ui.log(`knobs: theme not applied: ${String(error)}`)
  }
}

async function change($: EngineInterface, row: Row, value: string): Promise<void> {
  const now = await read($, settings)
  const isSwitch = row.options === ON_OFF
  const next = withDefaults({
    ...now,
    [row.section]: { ...now[row.section], [row.key]: isSwitch ? value === 'on' : value },
  })
  // Shown and applied first, so a slow save never holds up a pick.
  await update($, settings, () => next)
  if (row.section === 'readability' || row.section === 'colors') await apply($, next)
  // Sound changes play a sample.
  if (row.section === 'alerts' && (row.key === 'volume' || row.key === 'set' || (row.key === 'mode' && value !== 'off'))) void preview($, next.alerts)
  seen = JSON.stringify(next)
  // Not awaited: a pick's handler must finish, or the next pick waits behind it.
  void save($, next)
}

async function save($: EngineInterface, next: KnobSettings): Promise<void> {
  saving++
  try {
    await $.store.set(STORE_KEY, next)
  } catch (error) {
    $.ui.log(`knobs: settings not saved: ${String(error)}`)
  } finally {
    saving--
  }
}

/** Takes up settings another session saved. */
async function follow($: EngineInterface): Promise<void> {
  if (following || saving > 0) return
  following = true
  try {
    const stored = withDefaults(await $.store.get(STORE_KEY))
    const text = JSON.stringify(stored)
    if (text === seen || saving > 0) return
    seen = text
    const now = await read($, settings)
    if (JSON.stringify(now) === text) return
    await update($, settings, () => stored)
    if (JSON.stringify(buildTheme(now)) !== JSON.stringify(buildTheme(stored))) await apply($, stored)
  } catch {
    // The next check tries again.
  } finally {
    following = false
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const s = withDefaults(await $.store.get(STORE_KEY))
    seen = JSON.stringify(s)
    await update($, settings, () => s)
    await apply($, s)
    follower?.cancel()
    follower = $.clock.every(FOLLOW_MS, () => follow($))
    await $.command.register({ name: 'knobs', description: 'Open the Knobs settings' })
    await $.command.register({ name: 'knobs-find', description: 'Find text in this session and jump to it' })
    await $.command.register({ name: 'knobs-export', description: 'Save this session as Markdown (optionally to a folder or .md path)' })
    const result = await next(e)
    // Adopts agents that were running before the mod loaded.
    await sync($)
    void sampleUsage($)
    startStamps($)
    return result
  })

  on('command.run', { command: 'knobs' }, async $ => {
    await openKnobs($)
    return { text: 'Knobs settings are open.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const table = $.ui.resolve(e)
    const { Box, Text, Select, Input, Button } = table
    const Svg = e.surface !== 'terminal' && 'Svg' in table ? table.Svg : undefined
    const s = await read($, settings)
    const upNext = KINDS[(await read($, nextSound)) % KINDS.length]!
    // Where the app does not report window focus (the desktop app), Only when away cannot tell: it is not offered.
    const { value: focus } = await $.state.get({ plugin: 'engine', key: 'focus' } as const)
    const optionsOf = (row: Row): Option[] =>
      row.section === 'alerts' && row.key === 'mode' && focus === 'unknown' && s.alerts.mode !== 'away'
        ? row.options.filter(o => o.value !== 'away')
        : row.options
    const u = await read($, usage)
    const five = await read($, usageFive)
    if (e.props.placement === 'widget') return <Text>Knobs settings</Text>

    const line = (row: Row): RenderElement => (
      <Box key={`${row.section}.${row.key}`} flexDirection="row" gap={1} alignItems="center">
        <Box width={16} flexShrink={0}>
          <Text>{row.label}</Text>
        </Box>
        {row.button !== undefined ? (
          <Button
            key={`${row.section}.${row.key}.c`}
            label={`${row.button}: ${upNext.name}`}
            onPress={async () => {
              await preview($, s.alerts, upNext.kind)
              await update($, nextSound, n => (n + 1) % KINDS.length)
            }}
          />
        ) : row.input !== undefined ? (
          <Input
            key={`${row.section}.${row.key}.c`}
            placeholder={row.input}
            value={drafts.get(`${row.section}.${row.key}`) ?? valueOf(s, row)}
            submitLabel="save"
            onInput={v => {
              drafts.set(`${row.section}.${row.key}`, v)
            }}
            onSubmit={v => {
              drafts.delete(`${row.section}.${row.key}`)
              return change($, row, v)
            }}
          />
        ) : (
          <Select
            key={`${row.section}.${row.key}.c`}
            options={optionsOf(row)}
            value={valueOf(s, row)}
            onSelect={v => change($, row, v)}
          />
        )}
      </Box>
    )

    // The engine scrolls a pane by counted rows, but the desktop draws pickers, headings and the chart
    // taller than a row: padding at the end lets the wheel reach the bottom.
    const shownRows = PAGE.flatMap(p => p.groups.flatMap(g => g.rows)).filter(r => !r.shown || r.shown(s)).length
    const heads = PAGE.length + PAGE.flatMap(p => p.groups).filter(g => g.head).length
    const spacer = e.surface === 'desktop' ? Math.ceil(shownRows * 0.8 + heads + (u && Svg ? 5 : 0) + (five && Svg ? 6 : 0)) : 0

    return (
      <Box flexDirection="column" gap={2}>
        <Box flexDirection="column">
          <Text size="title" weight="bold" color="text-accent">
            Knobs
          </Text>
          <Text dimColor size="caption">The knobs Claude didn't come with.</Text>
        </Box>
        {PAGE.map(part => (
          <Box key={part.head} flexDirection="column" gap={1}>
            <Box flexDirection="column">
              <Text size="heading" weight="semibold">{part.head}</Text>
              <Text dimColor size="footnote">{part.note}</Text>
            </Box>
            {part.info === 'usage' ? (
              u ? (
                <Box flexDirection="column">
                  <Text>{describe(u.view)}</Text>
                  {Svg ? <Svg source={u.chart} alt="This week's usage against your usual week and an even pace" width={320} height={90} /> : null}
                  {Svg ? <Text dimColor size="footnote">Blue: this week. Gray: your usual week. Dashed: even pace.</Text> : null}
                  {five ? (
                    <Box flexDirection="column" marginTop={1}>
                      <Text>{describeFive(five.view)}</Text>
                      {Svg ? <Svg source={five.chart} alt="This 5-hour window's usage against your usual window and an even pace" width={320} height={90} /> : null}
                      {Svg ? <Text dimColor size="footnote">Blue: this window. Gray: your usual window. Dashed: even pace.</Text> : null}
                    </Box>
                  ) : null}
                </Box>
              ) : (
                <Text dimColor>No usage read yet. It appears after the next reply, on a subscription.</Text>
              )
            ) : null}
            {part.groups.map((group, i) => (
              <Box key={group.head ?? String(i)} flexDirection="column" gap={1} marginTop={group.head && i > 0 ? 1 : 0}>
                {group.head ? (
                  <Box flexDirection="column">
                    <Text weight="semibold">{group.head}</Text>
                    {group.note ? <Text dimColor size="footnote">{group.note}</Text> : null}
                  </Box>
                ) : null}
                {group.rows.filter(r => !r.shown || r.shown(s)).map(line)}
              </Box>
            ))}
          </Box>
        ))}
        {spacer ? <Box key="spacer" height={spacer} /> : null}
      </Box>
    )
  })

  // Claude is waiting on the person: a permission prompt, the app's own notice, or a question.
  on('classic.PermissionRequest', async ($, e, next) => {
    void alert($, 'input')
    return next(e)
  })
  on('classic.Notification', async ($, e, next) => {
    if (/permission|input|waiting/i.test(e.notification_type)) void alert($, 'input')
    return next(e)
  })
  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    void alert($, 'input')
    return next(e)
  })

  registerFind(on)
  registerMessages(on)
  registerUsage(on)
  registerExport(on)
  registerToolRows(on)
  registerAgents(on)
}
