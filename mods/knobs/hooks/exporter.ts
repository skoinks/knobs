import { atom, read } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { fileName, toMarkdown, topic } from './markdown'
import type { ExportMessage } from './markdown'
import { DEFAULTS } from './readable'

// Each file that reads a value declares its atom; register.tsx declares the same settings.
const settings = atom({ plugin: 'knobs', key: 'settings' } as const, DEFAULTS, { shape: 'settings-16' })

const DEFAULT_FOLDER = 'claude-exports'

function isAbsolute(path: string): boolean {
  return /^([a-zA-Z]:[\\/]|[\\/])/.test(path)
}

/** Writes this session as Markdown and says where. */
async function exportSession($: EngineInterface, args: string): Promise<string> {
  // By the session's id: every row since its last compaction, not only the newest 4096.
  let got = await $.session.messages({ id: await $.session.id() })
  if ('deny' in got) got = await $.session.messages()
  if ('deny' in got) return `Nothing exported: ${String(got.deny)}`
  const messages = got as unknown as ExportMessage[]
  const root = await $.session.root()
  const typed = args.trim().replace(/^(["'])(.*)\1$/, '$2').trim()
  const asked = typed || (await read($, settings)).export.folder || DEFAULT_FOLDER
  const base = isAbsolute(asked) ? asked : `${root}/${asked}`
  const now = new Date(await $.clock.now())
  const title = topic(messages)
  const path = /\.md$/i.test(base) ? base : `${base}/${fileName(title, now)}`
  await $.fs.write(path, toMarkdown(messages, title, now.toLocaleString()))
  return `Exported ${messages.length} messages to ${path}`
}

/** /knobs-export [folder or file]: the session as Markdown. */
export function registerExport(on: Parameters<Register>[0]): void {
  on('command.run', { command: 'knobs-export' }, async ($, e) => {
    try {
      return { text: await exportSession($, e.args) }
    } catch (error) {
      return { text: `Export failed: ${String(error)}` }
    }
  })
}
