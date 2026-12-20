import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderElement, RenderInput } from 'claude-code'

import type { FindState } from '../types'
import { openKnobs } from './pane'
import { findMatches, rowsFor } from './search'
import { hasUsage, hideUsageGraph, isUsageGraphShown, showUsageGraph } from './usageband'
import { sampleUsage } from './usagehooks'
import type { FindMessage, Match } from './search'


const find = atom({ plugin: 'knobs', key: 'find' } as const, { open: false, query: '', matches: [], index: 0 } as FindState, {
  shape: 'find-2',
})

// Transcript rows seen drawn, by their id, with the start of their text: where a message's own id does
// not scroll, a row holding the searched text is tried instead. Kept to the most recent rows.
const rows = new Map<string, string>()
const ROWS_KEPT = 3000
const ROW_TEXT = 2000

export function noteRow(id: string, text: string): void {
  rows.delete(id)
  rows.set(id, text.slice(0, ROW_TEXT))
  if (rows.size > ROWS_KEPT) rows.delete(rows.keys().next().value!)
}

// What is typed in the search box, kept here so a redraw of the band does not put the old query back.
let draft = ''
// Set when find opens, so the search box takes the keyboard once the bar is drawn.
let wantsFocus = false

async function reveal($: EngineInterface, ids: readonly string[]): Promise<boolean> {
  for (const id of ids) {
    try {
      const moved = await $.ui.scroll({ to: { requestId: id }, block: 'center' })
      if (!('deny' in moved)) return true
    } catch (error) {
      $.ui.log(`knobs: find could not scroll to ${id}: ${String(error)}`)
    }
  }
  return false
}

async function go($: EngineInterface, index: number): Promise<void> {
  const f = await read($, find)
  if (f.matches.length === 0) return
  const i = ((index % f.matches.length) + f.matches.length) % f.matches.length
  const m: Match = f.matches[i]!
  const ids = [m.target, ...(m.message ? [m.message] : []), ...rowsFor(rows, m.snippet, f.query)]
  const moved = await reveal($, ids)
  await update($, find, s => ({ ...s, index: i, note: moved ? undefined : 'This match is not on screen yet. Scroll up to load older messages, then try again.' }))
}

async function search($: EngineInterface, query: string): Promise<void> {
  draft = query
  const read_ = await $.session.messages({ last: 4096 })
  const messages: FindMessage[] = 'deny' in read_ ? [] : (read_ as unknown as FindMessage[])
  const matches = findMatches(messages, query)
  await update($, find, () => ({ open: true, query, matches, index: 0 }))
  if (matches.length) await go($, 0)
}

// The band's id, once drawn, so opening find can put the keyboard in its search box.
let bandId: string | undefined

/** Shows the find bar above the message box, searching for `query` when one is given. */
export async function openFind($: EngineInterface, query: string): Promise<void> {
  wantsFocus = true
  await update($, find, f => ({ ...f, open: true }))
  if (query.trim()) await search($, query.trim())
  else draft = (await read($, find)).query
  if (bandId) await focusBox($, bandId)
}

async function focusBox($: EngineInterface, id: string): Promise<void> {
  wantsFocus = false
  await $.ui.focus({ requestId: id, key: 'q' }).catch(() => {})
}

async function closeFind($: EngineInterface): Promise<void> {
  await update($, find, f => ({ ...f, open: false, note: undefined }))
}

/** The find bar for the band above the message box, or undefined while find is closed. */
export async function findBar($: EngineInterface, e: RenderInput<'AbovePrompt'>): Promise<RenderElement | undefined> {
  const f = await read($, find)
  if (!f.open) return undefined
  bandId = e.requestId
  if (wantsFocus) void focusBox($, e.requestId)
  const { Box, Text, Button, Input } = $.ui.resolve(e)
  const count = f.matches.length
    ? `${f.index + 1} of ${f.matches.length}${f.matches.length >= 200 ? '+' : ''}`
    : f.query
      ? 'No matches'
      : ''
  const m = f.matches[f.index]
  return (
    <Box key="find" flexDirection="column">
      <Box flexDirection="row" gap={1} alignItems="center">
        <Box width={36} flexShrink={0}>
          <Input
            key="q"
            placeholder="Search this session"
            value={draft}
            submitLabel="Find"
            autoFocus
            onInput={v => {
              draft = v
            }}
            onSubmit={v => search($, v)}
          />
        </Box>
        {count ? <Text dimColor>{count}</Text> : null}
        <Button key="prev" label="Previous" onPress={() => go($, f.index - 1)} />
        <Button key="next" label="Next" onPress={() => go($, f.index + 1)} />
        <Button key="close" label="Close" onPress={() => closeFind($)} />
      </Box>
      {m ? (
        <Text dimColor wrap="truncate-end">
          {m.who}
          {m.tool ? ` ${m.tool}` : ''}: {m.snippet}
        </Text>
      ) : null}
      {f.note ? <Text dimColor size="footnote">{f.note}</Text> : null}
    </Box>
  )
}

/** Find in this session: /knobs-find and a right-click row open a bar above the message box. */
export function registerFind(on: Parameters<Register>[0]): void {
  on('command.run', { command: 'knobs-find' }, async ($, e) => {
    await openFind($, e.args)
    return { text: 'Find is open above the message box.' }
  })

  // The right-click menu: find in this session or the selected text, the usage graph, and the settings.
  on('ui.render', { component: 'ContextMenu' }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const usage = await hasUsage($)
    const usageShown = usage && (await isUsageGraphShown($))
    const selected = e.props.selection?.text.replace(/\s+/g, ' ').trim().slice(0, 200)
    return (
      <Box flexDirection="column">
        {selected ? (
          <Button key="knobs-find-selection" onPress={() => openFind($, selected)}>
            Find in session <Text dimColor>{selected.length > 40 ? `${selected.slice(0, 37)}...` : selected}</Text>
          </Button>
        ) : (
          <Button key="knobs-find" onPress={() => openFind($, '')}>
            Find in session
          </Button>
        )}
        {usage ? (
          <Button key="knobs-usage" onPress={async () => (usageShown ? hideUsageGraph($) : (await sampleUsage($), showUsageGraph($)))}>
            {usageShown ? 'Hide usage graph' : 'Usage graph'}
          </Button>
        ) : null}
        <Button key="knobs-settings" onPress={() => openKnobs($)}>
          Knobs settings
        </Button>
      </Box>
    )
  })
}
