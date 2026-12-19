// Pure: long fenced code blocks in a reply's markdown, folded or collapsed. No `$`, so tests call it directly.

/** A folded block keeps this many lines, and only blocks longer than FOLD_OVER fold. */
export const FOLD_LINES = 6
export const FOLD_OVER = 12

const OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/

/** The text with closed top-level fences shortened, and how many were. An unclosed fence is left whole. */
export function foldFences(text: string, mode: 'fold' | 'collapse'): { text: string; folded: number } {
  const lines = text.split('\n')
  const out: string[] = []
  let folded = 0
  for (let i = 0; i < lines.length; i++) {
    const open = OPEN.exec(lines[i]!)
    if (!open) {
      out.push(lines[i]!)
      continue
    }
    const fence = open[1]!
    const close = new RegExp(`^ {0,3}${fence[0] === '`' ? '`' : '~'}{${fence.length},}\\s*$`)
    let end = i + 1
    while (end < lines.length && !close.test(lines[end]!)) end++
    if (end >= lines.length) {
      out.push(...lines.slice(i))
      break
    }
    const body = lines.slice(i + 1, end)
    const language = open[2]!.trim().split(/\s+/)[0] || 'Code'
    if (mode === 'collapse') {
      out.push(`*${language}, ${body.length} ${body.length === 1 ? 'line' : 'lines'} hidden*`)
      folded++
    } else if (body.length > FOLD_OVER) {
      out.push(lines[i]!, ...body.slice(0, FOLD_LINES), '...', lines[end]!)
      out.push(`*${body.length - FOLD_LINES} more lines*`)
      folded++
    } else {
      out.push(...lines.slice(i, end + 1))
    }
    i = end
  }
  return { text: out.join('\n'), folded }
}
