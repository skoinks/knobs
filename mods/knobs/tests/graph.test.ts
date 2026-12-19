import { expect, test } from 'claude-code/testing'

import type { AgentRow } from '../types'
import { branchLabel, buildGraph, duration, esc, laneOrder, summary } from '../hooks/graph'

const row = (over: Partial<AgentRow>): AgentRow => ({
  id: 'a',
  type: 'Explore',
  description: 'find save format',
  prompt: 'look',
  status: 'running',
  startedAt: 1000,
  toolCount: 0,
  ...over,
})

test('children follow their parent in lane order', async () => {
  const rows = [
    row({ id: 'b', startedAt: 2000 }),
    row({ id: 'c', parentId: 'a', startedAt: 3000 }),
    row({ id: 'a', startedAt: 1000 }),
  ]
  expect(laneOrder(rows).map(r => r.id)).toEqual(['a', 'c', 'b'])
})

test('a running branch pulses and a done one merges back', async () => {
  const g = buildGraph(
    [row({ id: 'a' }), row({ id: 'b', status: 'completed', endedAt: 5000, tokens: 31000 })],
    9000,
    800,
  )
  expect(g.source).toContain('<animate')
  expect(g.source).toContain('31k tok')
  expect(g.alt).toBe('Agent graph: 2 agents, 1 running')
})

test('labels are escaped', async () => {
  const g = buildGraph([row({ description: '<b> & "x"' })], 2000, 800)
  expect(g.source).toContain('&lt;b&gt; &amp; &quot;x&quot;')
  expect(g.source).not.toContain('<b>')
  expect(esc('a\nb')).toBe('a b')
})

test('formats durations and summaries', async () => {
  expect(duration(72000)).toBe('1m12s')
  expect(duration(9000)).toBe('9s')
  expect(summary([row({}), row({ id: 'b', status: 'failed' })])).toBe('1 running, 0 done, 1 failed')
})

test('the default agent type is left out of labels', async () => {
  expect(branchLabel({ type: 'general-purpose', description: 'fix build' })).toBe('fix build')
  expect(branchLabel({ type: 'Explore', description: 'find save' })).toBe('Explore  find save')
})
