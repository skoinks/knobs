import { atom, read } from 'claude-code'
import type { Register } from 'claude-code'

import { DEFAULTS, hidesCall, hidesGroup } from './readable'

// Each file that reads a value declares its atom; register.tsx declares the same settings.
const settings = atom({ plugin: 'knobs', key: 'settings' } as const, DEFAULTS, { shape: 'settings-15' })

/** Tool rows and folded runs drawn as nothing, as Tool rows > Show asks. */
export function registerToolRows(on: Parameters<Register>[0]): void {
  // The full transcript (ctrl+o) passes isExpanded and always shows every row.
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (!hidesCall((await read($, settings)).readability.toolShow, e.props)) return next(e)
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    if (!hidesGroup((await read($, settings)).readability.toolShow, e.props)) return next(e)
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
}
