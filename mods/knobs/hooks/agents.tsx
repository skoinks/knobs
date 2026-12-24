import { atom, read, update } from 'claude-code'
import type { AgentInfo, EngineInterface, Register, RenderElement, RenderInput, Timer } from 'claude-code'

import type { AgentRow, AgentStatus } from '../types'
import { buildGraph, clip, summary } from './graph'
import { alert } from './alerts'
import { findBar } from './find'
import { stampsAfterTurn } from './messages'
import { usageRow } from './usageband'
import { DEFAULTS } from './readable'

// Bump a shape when its type changes: the older value is then dropped.
// Each file that reads a value declares its atom; register.tsx declares the same settings.
const settings = atom({ plugin: 'knobs', key: 'settings' } as const, DEFAULTS, { shape: 'settings-16' })
const agents = atom({ plugin: 'knobs', key: 'agents' } as const, [] as AgentRow[], { shape: 'agents-1' })
// Written on a timer while an agent runs, so the band redraws its timers.
const tick = atom({ plugin: 'knobs', key: 'tick' } as const, 0)

// Kept slow: each redraw swaps the whole picture.
const TICK_MS = 5000

const ARG_KEYS = ['file_path', 'path', 'pattern', 'command', 'url', 'query', 'description', 'skill']

function toolArg(e: object): string {
  const fields = e as Record<string, unknown>
  for (const key of ARG_KEYS) {
    const value = fields[key]
    if (typeof value === 'string' && value) return clip(value, 60)
  }
  return ''
}

function endStatus(reason: string): AgentStatus {
  if (reason === 'answer') return 'completed'
  if (reason === 'aborted') return 'stopped'
  return 'failed'
}

function patch(list: AgentRow[], id: string, fn: (row: AgentRow) => AgentRow): AgentRow[] {
  return list.map(row => (row.id === id ? fn(row) : row))
}

let ticker: Timer | undefined

async function tickOnce($: EngineInterface) {
  const list = await read($, agents)
  const { byId } = await engineAgents($).catch(() => ({ byId: undefined }))
  // A run can end without an event, such as a stop once its turn is over.
  if (byId && list.some(row => row.status === 'running' && !isLive(byId.get(row.id)))) await sync($)
  else await update($, tick, n => n + 1)
}

async function refresh($: EngineInterface) {
  const list = await read($, agents)
  const running = list.filter(r => r.status === 'running').length
  if (running > 0 && !ticker) {
    ticker = $.clock.every(TICK_MS, () => {
      void tickOnce($)
    })
  } else if (running === 0 && ticker) {
    ticker.cancel()
    ticker = undefined
    await update($, tick, n => n + 1)
  }
}

// taskStatus, not status: a finished agent whose background command is still open has status 'waiting'.
const isLive = (a: AgentInfo | undefined): boolean => a?.taskStatus === 'pending' || a?.taskStatus === 'running'

function goneStatus(a: AgentInfo | undefined): AgentStatus {
  return a?.taskStatus === 'completed' || a?.taskStatus === 'failed' ? a.taskStatus : 'stopped'
}

async function engineAgents($: EngineInterface) {
  const all = (await $.agent.list()).filter(a => a.kind === 'local_agent')
  return { live: all.filter(isLive), byId: new Map(all.map(a => [a.id, a])) }
}

// Ids already looked up in $.agent.list(), so an unknown id costs one lookup.
const looked = new Set<string>()

// Match rows to the engine's agent list: adopt agents that were running before
// this mod loaded, and end rows whose loop is gone.
export async function sync($: EngineInterface) {
  const { live, byId } = await engineAgents($)
  const now = await $.clock.now()
  await update($, agents, list => {
    const known = new Set(list.map(r => r.id))
    const ended = list.map(row =>
      row.status === 'running' && !isLive(byId.get(row.id))
        ? { ...row, status: goneStatus(byId.get(row.id)), endedAt: now, tool: undefined }
        : row,
    )
    const adopted: AgentRow[] = live
      .filter(a => !known.has(a.id))
      .map(a => ({
        id: a.id,
        parentId: a.parentId,
        type: a.type,
        description: a.description,
        prompt: clip(a.label, 400),
        model: a.model,
        status: 'running' as const,
        startedAt: a.startTime,
        toolCount: 0,
        tokens: a.tokenCount || undefined,
      }))
    return [...ended, ...adopted].slice(-50)
  })
  await refresh($)
}

async function ensureKnown($: EngineInterface, id: string) {
  if (looked.has(id)) return
  looked.add(id)
  const list = await read($, agents)
  if (!list.some(r => r.id === id)) await sync($)
}

/** Tracks this session's subagents and draws them as a graph above the message box. Call sync() at session start. */
export function registerAgents(on: Parameters<Register>[0]): void {

  // A prompt the person submits starts a fresh graph; agents still running stay.
  // Not turn.start: background agents reporting back start main turns too.
  on('prompt.submit', async ($, e, next) => {
    await update($, agents, list => list.filter(row => row.status === 'running'))
    return next(e)
  })

  // A resumed agent runs again.
  on('turn.start', async ($, e, next) => {
    const id = e.agentId
    if (id !== undefined) {
      await ensureKnown($, id)
      await update($, agents, list =>
        patch(list, id, row => (row.status === 'running' ? row : { ...row, status: 'running', endedAt: undefined })),
      )
      await refresh($)
    }
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    const result = await next(e)
    if (result.deny !== undefined || !result.agentId) return result
    const row: AgentRow = {
      id: result.agentId,
      parentId: e.parentAgentId,
      type: e.subagentType,
      description: e.description || clip(e.prompt, 40),
      prompt: clip(e.prompt, 400),
      model: result.model,
      status: 'running',
      startedAt: await $.clock.now(),
      toolCount: 0,
    }
    await update($, agents, list => [...list.filter(r => r.id !== row.id), row].slice(-50))
    await refresh($)
    return result
  })

  on('tool.call', async ($, e, next) => {
    const id = e.agentId
    if (id === undefined) return next(e)
    await ensureKnown($, id)
    const arg = toolArg(e)
    await update($, agents, list =>
      patch(list, id, row => ({
        ...row,
        tool: e.tool,
        lastTool: arg ? `${e.tool} ${arg}` : e.tool,
        toolCount: row.toolCount + 1,
      })),
    )
    // One write per call: each write redraws the band.
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const id = e.agentId
    if (id === undefined) stampsAfterTurn($)
    if (id !== undefined) {
      const now = await $.clock.now()
      const usage = e.usage
      const used = usage ? usage.input_tokens + usage.output_tokens + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) : undefined
      await update($, agents, list =>
        patch(list, id, row => ({
          ...row,
          status: endStatus(e.reason),
          endedAt: now,
          tool: undefined,
          tokens: used === undefined ? row.tokens : (row.tokens ?? 0) + used,
        })),
      )
      await refresh($)
    } else if (e.reason === 'answer') {
      void alert($, 'done')
    } else if (e.reason === 'error' || e.reason === 'refusal') {
      void alert($, 'failed')
    }
    return next(e)
  })

  // The report says how the run really ended (a stop is not always an abort).
  on('agent.report', async ($, e, next) => {
    const status = e.status
    await update($, agents, list => patch(list, e.agentId, row => ({ ...row, status })))
    await refresh($)
    if (status === 'completed') {
      void alert($, 'agent')
    } else if (status === 'failed') {
      void alert($, 'failed')
    }
    return next(e)
  })

  // The band above the message box: the find bar while it is open, the usage graph while shown, then the agents.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const bar = await findBar($, e)
    const usage = await usageRow($, e)
    const graph = await graphRow($, e)
    if (!bar && !usage && !graph) return next(e)
    const { Box } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" gap={1}>
        {bar ?? null}
        {usage ?? null}
        {graph ?? null}
      </Box>
    )
  })
}

async function graphRow($: EngineInterface, e: RenderInput<'AbovePrompt'>): Promise<RenderElement | undefined> {
  const graphSettings = (await read($, settings)).graph
  if (!graphSettings.on) return undefined
  await read($, tick)
  const list = await read($, agents)
  if (list.length === 0) return undefined

  const table = $.ui.resolve(e)
  const { Box, Text } = table
  // The terminal's table names Svg but draws it as nothing.
  const Svg = e.surface !== 'terminal' && 'Svg' in table ? table.Svg : undefined
  const now = await $.clock.now()
  const width = Math.max(420, Math.min(1400, e.props.bodyColumns * 8))
  const title = `Agents - ${summary(list)}`
  if (!Svg) return <Text key="graph" dimColor>{title}</Text>
  const graph = buildGraph(list, now, width, title, graphSettings.colors)

  // Drawn as a plain image: the interactive frame reloads, and flashes, on every change.
  return (
    <Box key="graph">
      <Svg source={graph.source} alt={title} width={graph.width} height={graph.height} />
    </Box>
  )
}
