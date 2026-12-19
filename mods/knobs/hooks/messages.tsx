import { atom, memberOf, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { noteRow } from './find'
import { foldFences } from './fold'
import { DEFAULTS, stampLook } from './readable'
import { addLine, cap, endsReply, formatTime, formatTokens, newReplies, replyFiles, replyTokens, subscript, textKey } from './stamps'

// Each file that reads a value declares its atom; register.tsx declares the same settings.
const settings = atom({ plugin: 'knobs', key: 'settings' } as const, DEFAULTS, { shape: 'settings-15' })
// One per row, bumped when that row's time turns up after it was drawn without one, so only it redraws.
const found = atom({ plugin: 'knobs', key: 'stampFound' } as const, 0)
// Replies whose folded code is shown in full, by row.
const codeOpen = atom({ plugin: 'knobs', key: 'codeOpen' } as const, false)

// Message times read from the session's transcript file, by row id and API message id.
const times = new Map<string, number>()
// Typed prompts' times by their text, in order, and which row took which.
const typed = new Map<string, number[]>()
const replies = newReplies()
const taken = new Map<string, number>()
// Rows drawn without a time, with their text and how many reads have missed them.
const missing = new Map<string, { text?: string; tries: number }>()
// A row still without a time after this many reads is older than what was read, or no prompt: it stops asking.
const MAX_TRIES = 4
const CHUNK = 4 * 1024 * 1024
// Transcripts run to hundreds of MB: only the newest part is read at first, then what is added.
const FIRST_READ = 8 * 1024 * 1024
const TAIL_MS = 1500
// Ids and times kept per map; the oldest go first.
const KEPT = 20000
let path: string | undefined
let offset = 0
let carry = ''
let reading: Promise<void> | undefined
let lastTail = 0
let skipPartial = false
let logged = false

async function readMore($: EngineInterface): Promise<void> {
  path ??= (await $.session.info()).transcriptPath || undefined
  if (!path) return
  const { size } = await $.fs.stat(path)
  if (size < offset) {
    offset = 0
    carry = ''
  }
  if (offset === 0 && size > FIRST_READ) {
    offset = size - FIRST_READ
    skipPartial = true
  }
  while (offset < size) {
    const length = Math.min(CHUNK, size - offset)
    const text = (await $.fs.read(path, { offset, length })) as string
    offset += length
    const lines = (carry + text).split('\n')
    carry = lines.pop() ?? ''
    // A read that starts mid-file starts mid-line.
    if (skipPartial) {
      lines.shift()
      skipPartial = false
    }
    const before = replies.open
    const out = replies.out
    const edited = replies.edited.size
    for (const line of lines) addLine(times, line, typed, replies)
    cap(times, KEPT)
    cap(typed, KEPT)
    cap(taken, KEPT)
    for (const kept of [replies.ends, replies.tokens, replies.files, replies.texts, replies.counted]) cap(kept, KEPT)
    // The block that ends the reply moved, or its counts grew: they redraw.
    if (before.join() !== replies.open.join() || out !== replies.out || edited !== replies.edited.size) {
      for (const id of new Set([...before, ...replies.open])) {
        if (!missing.has(id)) await update($, memberOf(found, { requestId: id }), n => n + 1)
      }
    }
  }
  for (const [id, row] of missing) {
    if (times.has(id) || (row.text !== undefined && typed.get(textKey(row.text))?.length)) {
      missing.delete(id)
      await update($, memberOf(found, { requestId: id }), n => n + 1)
    } else {
      row.tries++
    }
  }
}

/** Reads the transcript from where it left off; one read at a time. */
function catchUp($: EngineInterface): Promise<void> {
  reading ??= readMore($)
    .catch(error => {
      // A transcript not written yet is read on a later try.
      if (/ENOENT/.test(String(error))) {
        path = undefined
        return
      }
      if (!logged) $.ui.log(`knobs: message times not read: ${String(error)}`)
      logged = true
    })
    .finally(() => {
      reading = undefined
    })
  return reading
}

/** Starts reading message times, as at a session's start. */
export function startStamps($: EngineInterface): void {
  void catchUp($)
}

/** After a turn: its last lines are written about then, so read now and twice more. */
export function stampsAfterTurn($: EngineInterface): void {
  void catchUp($)
  $.clock.after(1500, () => void catchUp($))
  $.clock.after(5000, () => void catchUp($))
}

/** A row's time: by its id, else for a typed prompt the newest unclaimed time for its text
 * (the transcript draws its newest rows first). */
function timeOf(id: string, text?: string): number | undefined {
  const byId = times.get(id) ?? taken.get(id)
  if (byId !== undefined || text === undefined) return byId
  const list = typed.get(textKey(text))
  const t = list?.pop()
  if (t !== undefined) taken.set(id, t)
  return t
}

async function stamp($: EngineInterface, id: string, text?: string): Promise<string | undefined> {
  await read($, memberOf(found, { requestId: id }))
  const t = timeOf(id, text)
  if (t !== undefined) return formatTime(t, await $.clock.now())
  const row = missing.get(id) ?? { text, tries: 0 }
  missing.set(id, row)
  if (row.tries >= MAX_TRIES) return undefined
  const now = await $.clock.now()
  if (now - lastTail > TAIL_MS) {
    lastTail = now
    void catchUp($)
  }
  return undefined
}

/** Message rows: noted for find, drawn with their time and counts under them, and long code folded. */
export function registerMessages(on: Parameters<Register>[0]): void {
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    noteRow(e.requestId, e.props.text)
    const r = (await read($, settings)).readability
    if (r.timestamps !== 'mine' && r.timestamps !== 'both') return next(e)
    const time = await stamp($, e.requestId, e.props.text)
    if (!time) return next(e)
    // The desktop apps draw a prompt row from its text alone, so there the time goes into the text,
    // in subscript digits.
    if (e.surface !== 'terminal') {
      return next({ ...e, props: { ...e.props, text: `${e.props.text.trimEnd()}\n\n${subscript(time)}` } })
    }
    const row = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {row}
        <Text size="caption" {...stampLook(r)}>
          {time}
        </Text>
      </Box>
    )
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    noteRow(e.requestId, e.props.text)
    if (e.props.isSummary) return next(e)
    const r = (await read($, settings)).readability
    const showTime = r.timestamps === 'claude' || r.timestamps === 'both'
    const fold = r.codeShow === 'app' ? undefined : foldFences(e.props.text, r.codeShow)
    const folds = fold !== undefined && fold.folded > 0
    if (!showTime && r.tokens !== 'on' && r.files !== 'on' && !folds) return next(e)

    let info = ''
    if (showTime || r.tokens === 'on' || r.files === 'on') {
      // Read for every block, so a block redraws when it becomes or stops being the reply's last.
      const time = await stamp($, e.requestId)
      if (time && endsReply(replies, e.requestId)) {
        const tokens = r.tokens === 'on' ? replyTokens(replies, e.requestId) : undefined
        const files = r.files === 'on' ? replyFiles(replies, e.requestId) : undefined
        info = [
          showTime ? time : undefined,
          tokens ? formatTokens(tokens) : undefined,
          files ? `${files} ${files === 1 ? 'file' : 'files'} changed` : undefined,
        ]
          .filter(Boolean)
          .join(' · ')
      }
    }
    if (!info && !folds) return next(e)

    const open = memberOf(codeOpen, { requestId: e.requestId })
    const isOpen = folds && (await read($, open))
    const row = await next(folds && !isOpen ? { ...e, props: { ...e.props, text: fold.text } } : e)
    const { Box, Button, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {row}
        {folds ? (
          <Button key="code" label={isOpen ? 'Fold code' : 'Show all code'} onPress={() => update($, open, v => !v)} />
        ) : null}
        {info ? (
          <Text size="caption" {...stampLook(r)}>
            {info}
          </Text>
        ) : null}
      </Box>
    )
  })
}
