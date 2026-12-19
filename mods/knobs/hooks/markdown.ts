// Pure: a session's messages as Markdown. No `$`, so tests call it directly.

export type ExportMessage = {
  role: 'user' | 'assistant'
  text: string
  toolUses: readonly { tool: string; input: Record<string, unknown>; isError?: true }[]
}

const ARG_KEYS = ['command', 'file_path', 'path', 'pattern', 'url', 'query', 'description', 'skill', 'prompt']

function clip(text: string, max: number): string {
  const one = text.replace(/\s+/g, ' ').trim()
  return one.length <= max ? one : `${one.slice(0, max - 3)}...`
}

function toolLine(t: ExportMessage['toolUses'][number]): string {
  const key = ARG_KEYS.find(k => typeof t.input[k] === 'string' && t.input[k])
  const arg = key ? ` \`${clip(String(t.input[key]), 120).replace(/`/g, "'")}\`` : ''
  return `- ${t.tool}${arg}${t.isError ? ' (failed)' : ''}`
}

/** The first prompt, cut to a few words: what a file name and title start from. */
export function topic(messages: readonly ExportMessage[]): string {
  const first = messages.find(m => m.role === 'user' && m.text.trim())
  return clip(first?.text ?? 'session', 60)
}

/** A safe file name: date and time, then the topic. */
export function fileName(topicText: string, now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}${p(now.getMinutes())}`
  const words = topicText
    .replace(/[^\p{L}\p{N} -]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 8)
    .join(' ')
  return `${stamp} ${words || 'session'}.md`.replace(/\s+/g, ' ')
}

/** The whole session: each turn's text in full, tool calls as one line each. */
export function toMarkdown(messages: readonly ExportMessage[], title: string, when: string): string {
  const out: string[] = [`# ${title}`, '', `Exported ${when}`, '']
  let speaker: 'user' | 'assistant' | undefined
  for (const m of messages) {
    const text = m.text.trim()
    if (!text && m.toolUses.length === 0) continue
    if (m.role !== speaker) {
      out.push(m.role === 'user' ? '## You' : '## Claude', '')
      speaker = m.role
    }
    if (text) out.push(text, '')
    if (m.toolUses.length) out.push(...m.toolUses.map(toolLine), '')
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
}
