// Pure: message times from transcript lines, and how a time reads. No `$`, so tests call it directly.

const KIND = /"type":"(user|assistant)"/
const ID_TIME = /"uuid":"([0-9a-f-]{36})","timestamp":"([^"]+)"/
const API_ID = /"id":"(msg_[A-Za-z0-9]+)"/
const PROMPT_ID = /"promptId":"([0-9a-f-]{36})"/

/** A prompt's text as a key: spacing collapsed, cut short. */
export function textKey(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 300)
}

/** The text a person typed, from a user line whose content is plain text. */
function typedText(line: string): string | undefined {
  try {
    const d = JSON.parse(line) as { isMeta?: boolean; message?: { content?: unknown } }
    const c = d.message?.content
    if (d.isMeta) return undefined
    if (typeof c === 'string') return c
    if (Array.isArray(c) && c.length && c.every(b => (b as { type?: string }).type === 'text')) {
      return c.map(b => (b as { text?: string }).text ?? '').join('\n')
    }
  } catch {
    // Not a whole line.
  }
  return undefined
}

/** Whether a user line is a prompt someone sent, not command output, a task notice or injected text. */
function isPrompt(line: string, text: string): boolean {
  const origin = ORIGIN.exec(line)?.[1]
  if (origin) return origin === 'human'
  return !/^\s*<(local-command-|task-notification|system-reminder)/.test(text)
}

const ORIGIN = /"origin":\{"kind":"([a-z-]+)"/

/** Drops a map's or set's oldest entries past `max`. */
export function cap(entries: Map<string, unknown> | Set<string>, max: number): void {
  for (const key of entries.keys()) {
    if (entries.size <= max) return
    entries.delete(key)
  }
}

/** Which reply blocks end a reply: the last text block before the next prompt, and the newest one.
 * A reply's text block row is `<API message id>-t<n>`, n counting that message's text blocks. */
export type Replies = {
  open: string[]
  ends: Set<string>
  texts: Map<string, number>
  /** Output tokens of the reply under way: each API message's largest count, summed. */
  out: number
  counted: Map<string, number>
  /** Output tokens of each finished reply, by its end block's ids. */
  tokens: Map<string, number>
  /** Files the reply under way edited or wrote. */
  edited: Set<string>
  /** How many files each finished reply changed, by its end block's ids. */
  files: Map<string, number>
}

export function newReplies(): Replies {
  return { open: [], ends: new Set(), texts: new Map(), out: 0, counted: new Map(), tokens: new Map(), edited: new Set(), files: new Map() }
}

export function endsReply(r: Replies, id: string): boolean {
  return r.ends.has(id) || r.open.includes(id)
}

/** Output tokens of the reply that this block ends. */
export function replyTokens(r: Replies, id: string): number | undefined {
  return r.tokens.get(id) ?? (r.open.includes(id) ? r.out : undefined)
}

/** How many files the reply that this block ends changed. */
export function replyFiles(r: Replies, id: string): number | undefined {
  return r.files.get(id) ?? (r.open.includes(id) ? r.edited.size : undefined)
}

const EDITS = /"name":"(Edit|MultiEdit|Write|NotebookEdit)"/

/** The files a reply line's edit calls name. */
function editedFiles(line: string): string[] {
  if (!EDITS.test(line)) return []
  try {
    const d = JSON.parse(line) as { message?: { content?: { type?: string; name?: string; input?: Record<string, unknown> }[] } }
    return (d.message?.content ?? [])
      .filter(b => b.type === 'tool_use' && b.name && EDITS.test(`"name":"${b.name}"`))
      .map(b => b.input?.file_path ?? b.input?.notebook_path)
      .filter((f): f is string => typeof f === 'string')
  } catch {
    return []
  }
}

/** "840 tokens", "12.3k tokens". */
export function formatTokens(n: number): string {
  if (n < 1000) return `${n} tokens`
  const k = n / 1000
  return `${k < 100 ? k.toFixed(1).replace(/\.0$/, '') : Math.round(k)}k tokens`
}

const OUT = /"output_tokens":(\d+)/

/** Adds one transcript line's times: by its row id, for a reply by its API message id (the first block's),
 * and for a typed prompt by its text, for rows whose id is not the line's. */
export function addLine(
  times: Map<string, number>,
  line: string,
  typed?: Map<string, number[]>,
  replies?: Replies,
): boolean {
  if (!KIND.test(line)) return false
  const m = ID_TIME.exec(line)
  if (!m) return false
  const t = Date.parse(m[2]!)
  if (Number.isNaN(t)) return false
  times.set(m[1]!, t)
  const api = API_ID.exec(line)?.[1]
  if (api && !times.has(api)) times.set(api, t)
  // A prompt's rows share its prompt id; the first is when it was sent.
  const prompt = line.includes('"type":"user"') ? PROMPT_ID.exec(line)?.[1] : undefined
  if (prompt && !times.has(prompt)) times.set(prompt, t)
  const isUser = line.includes('"type":"user"')
  const text = isUser && (typed || replies) ? typedText(line) : undefined
  if (typed && text?.trim()) {
    const key = textKey(text)
    typed.set(key, [...(typed.get(key) ?? []), t])
  }
  if (replies && !line.includes('"isSidechain":true')) {
    // Every block's line of a message carries the message's usage so far: keep its largest.
    if (!isUser && api) {
      const was = replies.counted.get(api) ?? 0
      const now = Number(OUT.exec(line)?.[1] ?? 0)
      if (now > was) {
        replies.counted.set(api, now)
        replies.out += now - was
      }
    }
    if (!isUser) for (const f of editedFiles(line)) replies.edited.add(f)
    if (!isUser && api && line.includes('"type":"text"')) {
      const n = replies.texts.get(api) ?? 0
      replies.texts.set(api, n + 1)
      times.set(`${api}-t${n}`, t)
      replies.open = [`${api}-t${n}`]
    } else if (text?.trim() && isPrompt(line, text)) {
      for (const id of replies.open) {
        replies.ends.add(id)
        replies.tokens.set(id, replies.out)
        replies.files.set(id, replies.edited.size)
      }
      replies.open = []
      replies.out = 0
      replies.counted.clear()
      replies.edited.clear()
    }
  }
  return true
}

const SUB = '₀₁₂₃₄₅₆₇₈₉'

/** A time with subscript digits and a dot, "₂₃.₅₃", to sit small inside plain text. */
export function subscript(time: string): string {
  return time.replace(/\d/g, d => SUB[Number(d)]!).replace(/:/g, '.')
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "14:32" today, "Wed 14:32" this past week, "12 Dec 14:32" before that. */
export function formatTime(t: number, now: number): string {
  const d = new Date(t)
  const n = new Date(now)
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate()
  if (sameDay) return hm
  if (now - t < 6 * 24 * 60 * 60 * 1000) return `${DAYS[d.getDay()]} ${hm}`
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${hm}`
}
