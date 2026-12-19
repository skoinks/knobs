// Pure search over a session's messages. No `$`, so tests call it directly.

import type { Match } from '../types'

export type { Match }

export type FindMessage = {
  role: 'user' | 'assistant'
  text: string
  uuid?: string
  toolUses: readonly { tool_use_id: string; tool: string; input: Record<string, unknown>; text?: string }[]
}

const AROUND = 40
const MAX_MATCHES = 200

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** Every occurrence's surrounding text, one line each. */
export function snippets(text: string, query: string): string[] {
  const flat = oneLine(text)
  const lower = flat.toLowerCase()
  const q = query.toLowerCase()
  const out: string[] = []
  let at = lower.indexOf(q)
  while (at >= 0 && out.length < 20) {
    const start = Math.max(0, at - AROUND)
    const end = Math.min(flat.length, at + q.length + AROUND)
    out.push((start > 0 ? '...' : '') + flat.slice(start, end) + (end < flat.length ? '...' : ''))
    at = lower.indexOf(q, at + q.length)
  }
  return out
}

function inputText(input: Record<string, unknown>): string {
  return Object.values(input)
    .filter((v): v is string => typeof v === 'string')
    .join(' ')
}

/** Matches in transcript order: each message's text, then its tool calls' input and output. */
export function findMatches(messages: readonly FindMessage[], query: string): Match[] {
  const q = query.trim()
  if (q.length < 2) return []
  const out: Match[] = []
  for (const m of messages) {
    if (m.uuid) {
      for (const snippet of snippets(m.text, q)) out.push({ target: m.uuid, who: m.role === 'user' ? 'You' : 'Claude', snippet })
    }
    for (const t of m.toolUses) {
      // One match per tool call, at its first occurrence.
      const snippet = snippets(`${inputText(t.input)} ${t.text ?? ''}`, q)[0]
      if (snippet) out.push({ target: t.tool_use_id, message: m.uuid, who: 'Tool', tool: t.tool, snippet })
    }
    if (out.length >= MAX_MATCHES) break
  }
  return out.slice(0, MAX_MATCHES)
}

function norm(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase()
}

/** Drawn rows that hold this match, best first: the whole snippet, then a tighter slice around the query.
 * Used when a match's own id does not scroll, so Next lands on the right row and not the first that mentions the query. */
export function rowsFor(rows: Iterable<readonly [string, string]>, snippet: string, query: string): string[] {
  const core = norm(snippet.replace(/^\.\.\.|\.\.\.$/g, ''))
  const q = norm(query)
  const at = core.indexOf(q)
  const tight = at >= 0 ? core.slice(Math.max(0, at - 15), at + q.length + 15) : q
  const list = [...rows].map(([id, text]) => [id, norm(text)] as const)
  const whole = list.filter(([, t]) => t.includes(core)).map(([id]) => id)
  const near = list.filter(([id, t]) => !whole.includes(id) && t.includes(tight)).map(([id]) => id)
  return [...whole, ...near]
}
