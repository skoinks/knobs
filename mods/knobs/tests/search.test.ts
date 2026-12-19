import { expect, test } from 'claude-code/testing'

import { findMatches, rowsFor, snippets } from '../hooks/search'

const MESSAGES = [
  { role: 'user' as const, uuid: 'u1', text: 'Please fix the palette picker', toolUses: [] },
  {
    role: 'assistant' as const,
    uuid: 'a1',
    text: 'The palette reverts because each session sets its own palette.',
    toolUses: [{ tool_use_id: 't1', tool: 'Grep', input: { pattern: 'palette' }, text: 'hooks/palettes.ts' }],
  },
]

test('every occurrence is a match, in transcript order, tool calls after their message', async () => {
  const m = findMatches(MESSAGES, 'Palette')
  expect(m.map(x => x.who)).toEqual(['You', 'Claude', 'Claude', 'Tool'])
  expect(m[3]).toMatchObject({ target: 't1', message: 'a1', tool: 'Grep' })
})

test('a query under two letters finds nothing', async () => {
  expect(findMatches(MESSAGES, 'p')).toEqual([])
})

test('snippets keep one line around the match', async () => {
  const s = snippets(`${'x '.repeat(60)}needle\n${'y '.repeat(60)}`, 'needle')
  expect(s).toHaveLength(1)
  expect(s[0]).toMatch(/^\.\.\..*needle.*\.\.\.$/)
  expect(s[0]!.includes('\n')).toBe(false)
})

test('the fallback row is the one holding this match, not the first that mentions the query', async () => {
  const rows = new Map([
    ['r1', 'the palette is in readable.ts'],
    ['r2', 'Each session sets its own palette, so it reverts'],
  ])
  expect(rowsFor(rows, '...sets its own palette, so it...', 'palette')).toEqual(['r2'])
  expect(rowsFor(rows, 'the palette is in', 'palette')[0]).toBe('r1')
})
