import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderElement, RenderInput, Timer } from 'claude-code'

import type { UsageShown } from '../types'
import { DEFAULTS } from './readable'
import { bandChart, describe, describeFive } from './usage'

// Each file that reads a value declares its atom; register.tsx and usagehooks.ts declare the same ones.
const settings = atom({ plugin: 'knobs', key: 'settings' } as const, DEFAULTS, { shape: 'settings-16' })
const usage = atom({ plugin: 'knobs', key: 'usage' } as const, null as UsageShown | null, { shape: 'usage-4' })
const usageFive = atom({ plugin: 'knobs', key: 'usageFive' } as const, null as UsageShown | null, { shape: 'usage-4' })
const usageBand = atom({ plugin: 'knobs', key: 'usageBand' } as const, 0)

const PINNED = -1
let hider: Timer | undefined

/** Shows the usage graph above the message box, for as long as the settings say. */
export async function showUsageGraph($: EngineInterface): Promise<void> {
  const graphFor = (await read($, settings)).usage.graphFor
  hider?.cancel()
  hider = undefined
  if (graphFor === 'always') {
    await update($, usageBand, () => PINNED)
    return
  }
  const ms = Number(graphFor) * 1000
  const until = (await $.clock.now()) + ms
  await update($, usageBand, () => until)
  hider = $.clock.after(ms, () => {
    hider = undefined
    void update($, usageBand, at => (at === until ? 0 : at))
  })
}

export async function hideUsageGraph($: EngineInterface): Promise<void> {
  hider?.cancel()
  hider = undefined
  await update($, usageBand, () => 0)
}

export async function isUsageGraphShown($: EngineInterface): Promise<boolean> {
  return (await read($, usageBand)) !== 0
}

/** Whether a limit has been read, so there is a graph to show. */
export async function hasUsage($: EngineInterface): Promise<boolean> {
  return (await read($, usage)) !== null
}

/** The usage graph for the band above the message box, or undefined while it is hidden. */
export async function usageRow($: EngineInterface, e: RenderInput<'AbovePrompt'>): Promise<RenderElement | undefined> {
  if ((await read($, usageBand)) === 0) return undefined
  const week = await read($, usage)
  if (!week) return undefined
  const five = await read($, usageFive)
  const table = $.ui.resolve(e)
  const { Box, Text } = table
  const alt = [describe(week.view), five ? describeFive(five.view) : ''].filter(Boolean).join(' ')
  // The terminal's table names Svg but draws it as nothing.
  const Svg = e.surface !== 'terminal' && 'Svg' in table ? table.Svg : undefined
  if (!Svg) return <Text key="usage" dimColor>{alt}</Text>
  const width = Math.max(360, Math.min(1400, e.props.bodyColumns * 8))
  const pic = bandChart(five ? [week, five] : [week], width)
  return (
    <Box key="usage">
      <Svg source={pic.source} alt={alt} width={pic.width} height={pic.height} />
    </Box>
  )
}
