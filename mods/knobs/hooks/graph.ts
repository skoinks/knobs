import type { AgentRow, AgentStatus } from '../types'

// Pure layout: agent rows in, SVG markup out. No `$`, so tests can call it directly.

export const LANE = 22
const TOP = 7
const MAIN_LINE_X = 48 // where the main line starts, after the "main" label
const ORIGIN = 58 // where time starts, so the first branch clears the label
const LEFT = 10
const LABEL_ROOM = 230
const CURVE = 14
export const MAX_LANES = 8

export type GraphScheme = {
  main: string
  text: string
  lanes: readonly string[]
  completed: string
  failed: string
  stopped: string
}

// Failed stays red and done stays green in every scheme, so status reads the same.
export const SCHEMES = {
  standard: {
    main: '#878787',
    text: '#8a8a8a',
    lanes: ['#7F77DD', '#1D9E75', '#D4537E', '#378ADD', '#BA7517', '#D85A30'],
    completed: '#639922',
    failed: '#E24B4A',
    stopped: '#878787',
  },
  soft: {
    main: '#8c8c8c',
    text: '#8a8a8a',
    lanes: ['#9a94d6', '#6fb79a', '#cf8ea8', '#7fa9d6', '#c6a46a', '#d08f74'],
    completed: '#8fb36a',
    failed: '#d47a79',
    stopped: '#8c8c8c',
  },
  vivid: {
    main: '#9a9a9a',
    text: '#9a9a9a',
    lanes: ['#339af0', '#ff922b', '#cc5de8', '#20c997', '#ffd43b', '#ff6b9a'],
    completed: '#51cf66',
    failed: '#ff6b6b',
    stopped: '#9a9a9a',
  },
  cool: {
    main: '#8a9099',
    text: '#8a9099',
    lanes: ['#4dabf7', '#38d9a9', '#91a7ff', '#3bc9db', '#74c0fc', '#63e6be'],
    completed: '#69db7c',
    failed: '#ff6b6b',
    stopped: '#8a9099',
  },
  warm: {
    main: '#998f87',
    text: '#998f87',
    lanes: ['#ffa94d', '#f783ac', '#ffd43b', '#e8590c', '#ff8787', '#fab005'],
    completed: '#82c91e',
    failed: '#e03131',
    stopped: '#998f87',
  },
  gray: {
    main: '#8a8a8a',
    text: '#8a8a8a',
    lanes: ['#b4b4b4', '#9c9c9c', '#c8c8c8', '#a8a8a8', '#909090', '#bebebe'],
    completed: '#639922',
    failed: '#E24B4A',
    stopped: '#8a8a8a',
  },
} as const satisfies Record<string, GraphScheme>

export type SchemeName = keyof typeof SCHEMES

export type Graph = { source: string; width: number; height: number; alt: string }

export function esc(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function clip(text: string, max: number): string {
  const one = text.replace(/\s+/g, ' ').trim()
  if (one.length <= max) return one
  return one.slice(0, max - 3).replace(/[\s,.;:-]+$/, '') + '...'
}

// The default type says nothing, so only other types are named.
const UNNAMED_TYPES = new Set(['general-purpose'])

export function branchLabel(row: Pick<AgentRow, 'type' | 'description'>): string {
  return UNNAMED_TYPES.has(row.type) ? row.description : `${row.type}  ${row.description}`
}

export function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return `${m}m${String(s % 60).padStart(2, '0')}s`
}

export function tokens(n: number | undefined): string {
  if (n === undefined) return ''
  return n >= 1000 ? `${Math.round(n / 1000)}k tok` : `${n} tok`
}

/** Parents first, each followed by its children, by start time. */
export function laneOrder(rows: readonly AgentRow[]): AgentRow[] {
  const ids = new Set(rows.map(r => r.id))
  const byStart = [...rows].sort((a, b) => a.startedAt - b.startedAt)
  const out: AgentRow[] = []
  const walk = (parent: string | undefined) => {
    for (const row of byStart) {
      const p = row.parentId && ids.has(row.parentId) ? row.parentId : undefined
      if (p === parent) {
        out.push(row)
        walk(row.id)
      }
    }
  }
  walk(undefined)
  return out
}

function statusText(row: AgentRow, now: number): string {
  const time = duration((row.endedAt ?? now) - row.startedAt)
  const tools = `${row.toolCount} tool${row.toolCount === 1 ? '' : 's'}`
  if (row.status === 'running') {
    return [row.tool ?? 'thinking', tools, time].join(' - ')
  }
  const end = row.status === 'completed' ? 'done' : row.status
  return [end, tools, time, tokens(row.tokens)].filter(Boolean).join(' - ')
}

export function buildGraph(
  rows: readonly AgentRow[],
  now: number,
  width: number,
  title = '',
  scheme: SchemeName = 'standard',
): Graph {
  const COLORS: GraphScheme = SCHEMES[scheme]
  const ordered = laneOrder(rows)
  const shown = ordered.slice(0, MAX_LANES)
  const hidden = ordered.length - shown.length
  const height = TOP + (shown.length + (hidden > 0 ? 1 : 0)) * LANE + 8
  const t0 = Math.min(...rows.map(r => r.startedAt))
  const span = Math.max(1000, now - t0)
  const right = width - LABEL_ROOM
  const x = (t: number) => ORIGIN + ((t - t0) / span) * (right - ORIGIN)

  const laneY = new Map<string, number>()
  shown.forEach((row, i) => laneY.set(row.id, TOP + (i + 1) * LANE))
  const parts: string[] = []

  parts.push(
    `<circle cx="${LEFT}" cy="${TOP}" r="4" fill="${COLORS.main}"/>`,
    `<text x="${LEFT + 8}" y="${TOP + 4}" font-size="11" fill="${COLORS.text}">main</text>`,
    `<line x1="${MAIN_LINE_X}" y1="${TOP}" x2="${right}" y2="${TOP}" stroke="${COLORS.main}" stroke-width="2"/>`,
    title ? `<text x="${right + 10}" y="${TOP + 4}" font-size="11" fill="${COLORS.text}">${esc(title)}</text>` : '',
  )

  shown.forEach((row, i) => {
    const color = COLORS.lanes[i % COLORS.lanes.length]
    const y = laneY.get(row.id)!
    const py = row.parentId ? laneY.get(row.parentId) ?? TOP : TOP
    const xs = x(row.startedAt)
    const xe = row.status === 'running' ? right : Math.max(xs + CURVE + 4, x(row.endedAt ?? now))
    const merges = row.status === 'completed'
    let d = `M${xs} ${py} C${xs + CURVE} ${py},${xs} ${y},${xs + CURVE} ${y} L${xe} ${y}`
    if (merges) d += ` C${xe + CURVE} ${y},${xe} ${py},${xe + CURVE} ${py}`
    const stroke = merges ? COLORS.main : color
    const tip = esc(
      [`${row.type}: ${row.description}`, row.model ?? '', row.lastTool ? `last: ${row.lastTool}` : '', clip(row.prompt, 300)]
        .filter(Boolean)
        .join(' | '),
    )
    parts.push(`<g><title>${tip}</title>`)
    parts.push(`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="2" opacity="${merges ? 0.6 : 1}"/>`)
    if (row.status === 'running') {
      parts.push(
        `<circle cx="${xe}" cy="${y}" r="5" fill="${color}"><animate attributeName="r" values="4;7;4" dur="1.4s" repeatCount="indefinite"/></circle>`,
      )
    } else if (row.status === 'completed') {
      parts.push(`<circle cx="${xe + CURVE}" cy="${py}" r="4" fill="${COLORS.completed}"/>`)
    } else if (row.status === 'failed') {
      parts.push(`<circle cx="${xe}" cy="${y}" r="5" fill="${COLORS.failed}"/>`)
    } else {
      parts.push(`<rect x="${xe - 4}" y="${y - 4}" width="8" height="8" fill="${COLORS.stopped}"/>`)
    }
    const label = esc(clip(branchLabel(row), 40))
    parts.push(`<text x="${xs + CURVE + 4}" y="${y - 5}" font-size="11" fill="${COLORS.text}">${label}</text>`)
    parts.push(
      `<text x="${(merges ? xe + CURVE : xe) + 10}" y="${y + 4}" font-size="11" fill="${COLORS.text}">${esc(statusText(row, now))}</text>`,
    )
    parts.push('</g>')
  })

  if (hidden > 0) {
    parts.push(
      `<text x="${ORIGIN}" y="${TOP + (shown.length + 1) * LANE + 4}" font-size="11" fill="${COLORS.text}">+${hidden} more</text>`,
    )
  }

  const running = rows.filter(r => r.status === 'running').length
  const alt = `Agent graph: ${rows.length} agents, ${running} running`
  const source =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif">` +
    parts.join('') +
    '</svg>'
  return { source, width, height, alt }
}

export function summary(rows: readonly AgentRow[]): string {
  const count = (s: AgentStatus) => rows.filter(r => r.status === s).length
  const bits = [
    `${count('running')} running`,
    `${count('completed')} done`,
    count('failed') ? `${count('failed')} failed` : '',
    count('stopped') ? `${count('stopped')} stopped` : '',
  ]
  return bits.filter(Boolean).join(', ')
}
