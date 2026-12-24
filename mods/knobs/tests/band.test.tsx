import { expect, mock, test } from 'claude-code/testing'

// Desktop draws the summary inside the Svg (its alt); the terminal draws a Text.
async function title(ui: { find: (q: { type: string }) => Promise<{ text: string; props: Record<string, unknown> } | undefined> }) {
  const svg = await ui.find({ type: 'Svg' })
  if (svg) return String(svg.props.alt)
  return (await ui.find({ type: 'Text' }))?.text ?? ''
}

const BAND = {
  plugin: 'knobs',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: true,
    maxRows: 20,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 19 },
    view: {},
  },
} as const

test('a spawned agent shows in the band until its run ends', async ($, on) => {
  const clock = mock.clock(on, { now: 1000 })
  on('ui.status', () => ({ value: undefined }))
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'a1' }))
  on('agent.list', () => ({ value: [{ id: 'a1', kind: 'local_agent', status: 'running', taskStatus: 'running' }] as never }))
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', (_, e) => ({ text: e.answer }))

  await $.agent.spawn({
    tool_use_id: 't1',
    prompt: 'Find where saves are written',
    description: 'find save format',
    subagentType: 'Explore',
  } as never)
  await $.tool.call({ tool: 'Grep', pattern: 'save', agentId: 'a1' } as never)

  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface } as never)
    expect(await title(ui)).toContain('1 running')
    await ui.unmount()
  }

  await clock.advance(72000)
  await $.turn.complete({
    answer: 'done',
    durationMs: 5000,
    isAborted: false,
    turnId: 'r1',
    agentId: 'a1',
    reason: 'answer',
  } as never)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  expect(await title(ui)).toContain('1 done')
  await ui.unmount()
})

test('the band stays empty with no agents', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('agents running before the mod loaded are adopted', async ($, on) => {
  mock.clock(on, { now: 50000 })
  on('ui.status', () => ({ value: undefined }))
  on('store.get', () => ({ value: undefined as never }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 't' } as never }))
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.list', () => ({
    value: [
      {
        id: 'old1',
        description: 'long research',
        type: 'general-purpose',
        status: 'waiting',
        kind: 'local_agent',
        taskStatus: 'running',
        label: 'still going',
        startTime: 1000,
        cwd: '/',
        tokenCount: 12000,
      },
    ] as never,
  }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as never)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  expect(await title(ui)).toContain('1 running')
  await ui.unmount()
})

test('a finished agent held by a background command is not running', async ($, on) => {
  const clock = mock.clock(on, { now: 50000 })
  on('ui.status', () => ({ value: undefined }))
  on('store.get', () => ({ value: undefined as never }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 't' } as never }))
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const agent = (id: string, taskStatus: string) => ({
    id, description: id, type: 'general-purpose', status: 'waiting', kind: 'local_agent', taskStatus, label: id, startTime: 1000, tokenCount: 0,
  })
  let list = [agent('held', 'completed'), agent('busy', 'running')]
  on('agent.list', () => ({ value: list as never }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as never)
  const adopted = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  expect(await title(adopted)).toContain('1 running, 0 done')
  await adopted.unmount()

  // It ends with no event: the next tick notices.
  list = [agent('held', 'completed'), agent('busy', 'completed')]
  await clock.advance(6000)
  const ended = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  expect(await title(ended)).toContain('0 running, 1 done')
  await ended.unmount()
})
