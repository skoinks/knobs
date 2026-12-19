import { expect, test } from 'claude-code/testing'

import { fileName, toMarkdown, topic } from '../hooks/markdown'

test('export writes turns in order with tool calls as lines', async () => {
  const md = toMarkdown(
    [
      { role: 'user', text: 'Fix the palette picker', toolUses: [] },
      { role: 'assistant', text: 'Looking.', toolUses: [{ tool: 'Grep', input: { pattern: 'palette' } }] },
      { role: 'user', text: '', toolUses: [] },
      { role: 'assistant', text: 'Fixed.', toolUses: [{ tool: 'Bash', input: { command: 'npm test' }, isError: true }] },
    ],
    'Fix the palette picker',
    'today',
  )
  expect(md).toBe(
    '# Fix the palette picker\n\nExported today\n\n## You\n\nFix the palette picker\n\n## Claude\n\nLooking.\n\n- Grep `palette`\n\nFixed.\n\n- Bash `npm test` (failed)\n',
  )
})

test('file names are dated and safe', async () => {
  const name = fileName(topic([{ role: 'user', text: 'Fix: the "palette" / picker?', toolUses: [] }]), new Date(2026, 11, 18, 9, 5))
  expect(name).toBe('2026-12-18 0905 Fix the palette picker.md')
})

import { addLine, cap, endsReply, formatTime, formatTokens, newReplies, replyFiles, replyTokens } from '../hooks/stamps'

test('message times come from transcript lines, by row id and API message id', async () => {
  const times = new Map<string, number>()
  const uuid = '936caa39-f451-4c3d-b679-e384d754ea7b'
  expect(addLine(times, `{"type":"assistant","message":{"id":"msg_01AB","content":[]},"uuid":"${uuid}","timestamp":"2026-12-18T10:44:45.794Z"}`)).toBe(true)
  expect(addLine(times, `{"type":"assistant","message":{"id":"msg_01AB"},"uuid":"${uuid.replace('9', '8')}","timestamp":"2026-12-18T10:45:00.000Z"}`)).toBe(true)
  expect(addLine(times, '{"type":"system","uuid":"x"}')).toBe(false)
  expect(times.get(uuid)).toBe(Date.parse('2026-12-18T10:44:45.794Z'))
  expect(times.get('msg_01AB')).toBe(Date.parse('2026-12-18T10:44:45.794Z'))
})

test('a time reads short today and longer further back', async () => {
  const now = new Date(2026, 11, 18, 20, 0).getTime()
  expect(formatTime(new Date(2026, 11, 18, 9, 5).getTime(), now)).toBe('09:05')
  expect(formatTime(new Date(2026, 11, 16, 14, 30).getTime(), now)).toBe('Wed 14:30')
  expect(formatTime(new Date(2026, 10, 2, 8, 0).getTime(), now)).toBe('2 Nov 08:00')
})

test('a typed prompt gets its time by text when its row id differs', async () => {
  const times = new Map<string, number>()
  const typed = new Map<string, number[]>()
  addLine(times, '{"type":"user","message":{"role":"user","content":"Build   them"},"uuid":"11111111-1111-1111-1111-111111111111","timestamp":"2026-12-18T10:00:00.000Z"}', typed)
  addLine(times, '{"type":"user","message":{"role":"user","content":[{"type":"text","text":"Build them"}]},"uuid":"22222222-2222-2222-2222-222222222222","timestamp":"2026-12-18T11:00:00.000Z"}', typed)
  addLine(times, '{"type":"user","isMeta":true,"message":{"role":"user","content":"Build them"},"uuid":"33333333-3333-3333-3333-333333333333","timestamp":"2026-12-18T12:00:00.000Z"}', typed)
  expect(typed.get('Build them')).toEqual([Date.parse('2026-12-18T10:00:00.000Z'), Date.parse('2026-12-18T11:00:00.000Z')])
})

test('a prompt id gives its rows the time the prompt was sent', async () => {
  const times = new Map<string, number>()
  addLine(times, '{"type":"user","promptId":"aaaaaaaa-1111-1111-1111-111111111111","message":{"role":"user","content":"hi"},"uuid":"bbbbbbbb-1111-1111-1111-111111111111","timestamp":"2026-12-18T09:00:00.000Z"}')
  addLine(times, '{"type":"user","promptId":"aaaaaaaa-1111-1111-1111-111111111111","message":{"role":"user","content":[]},"uuid":"cccccccc-1111-1111-1111-111111111111","timestamp":"2026-12-18T09:05:00.000Z"}')
  expect(times.get('aaaaaaaa-1111-1111-1111-111111111111')).toBe(Date.parse('2026-12-18T09:00:00.000Z'))
})

test("a reply's time goes on its last text block, before the next prompt", () => {
  const times = new Map<string, number>()
  const replies = newReplies()
  const at = (n: number) => `"uuid":"${String(n).repeat(8)}-1111-1111-1111-111111111111","timestamp":"2026-12-18T10:0${n}:00.000Z"`
  addLine(times, `{"type":"user","message":{"role":"user","content":"go"},${at(1)}}`, undefined, replies)
  addLine(times, `{"type":"assistant","message":{"id":"msg_A","content":[{"type":"text","text":"On it."}]},${at(2)}}`, undefined, replies)
  addLine(times, `{"type":"assistant","message":{"id":"msg_B","content":[{"type":"tool_use"}]},${at(3)}}`, undefined, replies)
  addLine(times, `{"type":"user","message":{"role":"user","content":[{"type":"tool_result"}]},${at(4)}}`, undefined, replies)
  addLine(times, `{"type":"assistant","message":{"id":"msg_C","content":[{"type":"text","text":"Done."}]},${at(5)}}`, undefined, replies)
  expect(endsReply(replies, 'msg_A-t0')).toBe(false)
  expect(endsReply(replies, 'msg_C-t0')).toBe(true)
  expect(endsReply(replies, 'msg_C-t0')).toBe(true)
  expect(times.get('msg_C-t0')).toBe(Date.parse('2026-12-18T10:05:00.000Z'))
  addLine(times, `{"type":"user","message":{"role":"user","content":"next"},${at(6)}}`, undefined, replies)
  addLine(times, `{"type":"assistant","message":{"id":"msg_D","content":[{"type":"text","text":"Sure."}]},${at(7)}}`, undefined, replies)
  expect(endsReply(replies, 'msg_C-t0')).toBe(true)
  expect(endsReply(replies, 'msg_D-t0')).toBe(true)
})

test("a reply's token count sums its messages' output once each, and resets at the next prompt", () => {
  const times = new Map<string, number>()
  const replies = newReplies()
  const line = (n: number, body: string) =>
    `{"type":"assistant",${body},"uuid":"${String(n).repeat(8)}-2222-2222-2222-222222222222","timestamp":"2026-12-18T10:0${n}:00.000Z"}`
  addLine(times, `{"type":"user","message":{"role":"user","content":"go"},"uuid":"11111111-2222-2222-2222-222222222222","timestamp":"2026-12-18T10:01:00.000Z"}`, undefined, replies)
  addLine(times, line(2, `"message":{"id":"msg_A","content":[{"type":"thinking"}],"usage":{"input_tokens":2,"output_tokens":1200}}`), undefined, replies)
  addLine(times, line(3, `"message":{"id":"msg_A","content":[{"type":"text","text":"x"}],"usage":{"input_tokens":2,"output_tokens":1200}}`), undefined, replies)
  addLine(times, line(4, `"message":{"id":"msg_B","content":[{"type":"text","text":"y"}],"usage":{"input_tokens":2,"output_tokens":300}}`), undefined, replies)
  expect(replyTokens(replies, 'msg_B-t0')).toBe(1500)
  addLine(times, `{"type":"user","message":{"role":"user","content":"next"},"uuid":"55555555-2222-2222-2222-222222222222","timestamp":"2026-12-18T10:05:00.000Z"}`, undefined, replies)
  expect(replyTokens(replies, 'msg_B-t0')).toBe(1500)
  expect(replies.out).toBe(0)
  expect(formatTokens(840)).toBe('840 tokens')
  expect(formatTokens(12345)).toBe('12.3k tokens')
  expect(formatTokens(2000)).toBe('2k tokens')
})

test("a reply's file count is the distinct files its edit calls named", () => {
  const times = new Map<string, number>()
  const replies = newReplies()
  const line = (n: number, content: string) =>
    `{"type":"assistant","message":{"id":"msg_${n}","content":[${content}]},"uuid":"${String(n).repeat(8)}-3333-3333-3333-333333333333","timestamp":"2026-12-18T10:0${n}:00.000Z"}`
  addLine(times, `{"type":"user","message":{"role":"user","content":"go"},"uuid":"11111111-3333-3333-3333-333333333333","timestamp":"2026-12-18T10:01:00.000Z"}`, undefined, replies)
  addLine(times, line(2, `{"type":"tool_use","id":"t1","name":"Edit","input":{"file_path":"a.ts","old_string":"x","new_string":"y"}}`), undefined, replies)
  addLine(times, line(3, `{"type":"tool_use","id":"t2","name":"Write","input":{"file_path":"b.ts","content":""}}`), undefined, replies)
  addLine(times, line(4, `{"type":"tool_use","id":"t3","name":"Edit","input":{"file_path":"a.ts","old_string":"y","new_string":"z"}}`), undefined, replies)
  addLine(times, line(5, `{"type":"tool_use","id":"t4","name":"Read","input":{"file_path":"c.ts"}}`), undefined, replies)
  addLine(times, line(6, `{"type":"text","text":"Done."}`), undefined, replies)
  expect(replyFiles(replies, 'msg_6-t0')).toBe(2)
})

test('only prompts someone sent end a reply, not command output or task notices', () => {
  const times = new Map<string, number>()
  const replies = newReplies()
  const at = (n: number) => `"uuid":"${String(n).repeat(8)}-4444-4444-4444-444444444444","timestamp":"2026-12-18T10:0${n}:00.000Z"`
  addLine(times, `{"type":"assistant","message":{"id":"msg_A","content":[{"type":"text","text":"Working."}]},${at(1)}}`, undefined, replies)
  addLine(times, `{"type":"user","message":{"role":"user","content":"<task-notification>done</task-notification>"},${at(2)}}`, undefined, replies)
  addLine(times, `{"type":"user","origin":{"kind":"task-notification"},"message":{"role":"user","content":"Task done"},${at(3)}}`, undefined, replies)
  expect(replies.ends.size).toBe(0)
  addLine(times, `{"type":"user","origin":{"kind":"human"},"message":{"role":"user","content":"thanks"},${at(4)}}`, undefined, replies)
  expect(endsReply(replies, 'msg_A-t0')).toBe(true)
  expect(replies.ends.size).toBe(1)
})

test('a message counts its largest output, as its lines are written', () => {
  const times = new Map<string, number>()
  const replies = newReplies()
  const at = (n: number) => `"uuid":"${String(n).repeat(8)}-5555-5555-5555-555555555555","timestamp":"2026-12-18T10:0${n}:00.000Z"`
  addLine(times, `{"type":"assistant","message":{"id":"msg_A","content":[{"type":"thinking"}],"usage":{"output_tokens":40}},${at(1)}}`, undefined, replies)
  addLine(times, `{"type":"assistant","message":{"id":"msg_A","content":[{"type":"text","text":"x"}],"usage":{"output_tokens":1299}},${at(2)}}`, undefined, replies)
  expect(replies.out).toBe(1299)
})

test('maps keep their newest entries', () => {
  const m = new Map([['a', 1], ['b', 2], ['c', 3]])
  cap(m, 2)
  expect([...m.keys()]).toEqual(['b', 'c'])
})
