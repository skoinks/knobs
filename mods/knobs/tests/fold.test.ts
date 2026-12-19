import { expect, test } from 'claude-code/testing'

import { foldFences } from '../hooks/fold'

const block = (n: number, lang = 'ts') => ['```' + lang, ...Array.from({ length: n }, (_, i) => `l${i + 1}`), '```'].join('\n')

test('only fences longer than the limit fold, counted without their fence lines', () => {
  expect(foldFences(block(12), 'fold').folded).toBe(0)
  const r = foldFences(`a\n${block(13)}\nb`, 'fold')
  expect(r.folded).toBe(1)
  expect(r.text).toBe(['a', '```ts', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6', '...', '```', '*7 more lines*', 'b'].join('\n'))
})

test('collapse turns every fence into one line, and an unclosed fence stays whole', () => {
  expect(foldFences(`${block(1, 'py')}\n${block(3, '')}`, 'collapse').text).toBe('*py, 1 line hidden*\n*Code, 3 lines hidden*')
  const open = 'x\n```ts\nstill streaming'
  expect(foldFences(open, 'collapse')).toEqual({ text: open, folded: 0 })
})
