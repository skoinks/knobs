import { expect, mock, test } from 'claude-code/testing'
import { subscript } from '../hooks/stamps'

const PANE = {
  plugin: 'knobs',
  component: 'Pane',
  requestId: 'knobs',
  props: {
    title: 'Knobs',
    isFocused: true,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

test('/knobs opens the pane, and a pick is stored and restyles the session', async ($, on) => {
  const store = new Map<string, unknown>()
  const themes: unknown[] = []
  let cleared = 0
  on('store.get', (_, e) => ({ value: store.get((e as { key: string }).key) as never }))
  on('store.set', (_, e) => {
    const { key, value } = e as { key: string; value: unknown }
    store.set(key, value)
    return { value: undefined as never }
  })
  on('theme.set', (_, e) => {
    themes.push(e)
    return { value: { isDrawn: true, requestId: 't' } as never }
  })
  on('theme.clear', () => {
    cleared++
    return { value: undefined as never }
  })
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('ui.open', () => ({ value: { isPlaced: true } as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(themes).toHaveLength(1)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Subagent Graph/ }))?.text).toBeDefined()
  expect(await ui.find({ type: 'Select', key: 'graph.colors.c' })).toBeDefined()

  await ui.select({ key: 'readability.mine.c', value: 'plain' })
  expect((store.get('settings') as { readability: { mine: string } }).readability.mine).toBe('plain')
  expect(themes).toHaveLength(2)

  // Everything back to the app's defaults clears the theme this mod set.
  for (const key of ['spacing', 'mine', 'replies']) await ui.select({ key: `readability.${key}.c`, value: 'app' })
  expect(cleared).toBe(1)
  await ui.unmount()
})

test('a session with every setting at the default sets no theme', async ($, on) => {
  let sets = 0
  on('store.get', () => ({ value: { readability: { spacing: 'app', mine: 'app', replies: 'app' } } as never }))
  on('theme.set', () => {
    sets++
    return { value: { isDrawn: true, requestId: 't' } as never }
  })
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('agent.list', () => ({ value: [] as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(sets).toBe(0)
})

test('a theme pick sends its colors with the style', async ($, on) => {
  const themes: { colors?: unknown; overrideColorScheme?: string; style?: unknown }[] = []
  on('store.get', () => ({ value: undefined as never }))
  on('store.set', () => ({ value: undefined as never }))
  on('theme.set', (_, e) => {
    themes.push(e as never)
    return { value: { isDrawn: true, requestId: 't' } as never }
  })
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Select', key: 'colors.contrast.c' })).toBeUndefined()
  await ui.select({ key: 'colors.palette.c', value: 'slate' })
  const last = themes.at(-1)
  expect(last?.colors).toBeDefined()
  expect(last?.style).toBeDefined()
  expect(await ui.find({ type: 'Select', key: 'colors.contrast.c' })).toBeDefined()
  await ui.unmount()
})

test('turning the agent graph off leaves the band to the engine', async ($, on) => {
  on('store.get', () => ({ value: { graph: { on: false } } as never }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 't' } as never }))
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('agent.list', () => ({ value: [] as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'a1' }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.agent.spawn({ tool_use_id: 't1', prompt: 'p', description: 'd', subagentType: 'Explore' } as never)

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await pane.find({ type: 'Select', key: 'graph.colors.c' })).toBeUndefined()
  await pane.unmount()

  const ui = await $.ui.mount({
    plugin: 'knobs',
    component: 'AbovePrompt',
    surface: 'desktop',
    props: { hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 20, bodyColumns: 100, scroll: { offset: 0, bodyRows: 19 }, view: {} },
  } as never)
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('a pick applies at once even when the save never finishes', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  let sets = 0
  on('store.get', () => ({ value: undefined as never }))
  on('store.set', () => new Promise<never>(() => {}))
  on('theme.set', () => {
    sets++
    return { value: { isDrawn: true, requestId: 't' } as never }
  })
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('agent.list', () => ({ value: [] as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const before = sets

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  void ui.select({ key: 'colors.palette.c', value: 'slate' })
  void ui.select({ key: 'colors.palette.c', value: 'mauve' })
  await clock.advance(10)
  expect(sets).toBe(before + 2)
  await ui.unmount()
})

test('a theme picked in another session is followed here', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  let stored: unknown = undefined
  const themes: { colors?: unknown }[] = []
  on('store.get', () => ({ value: stored as never }))
  on('theme.set', (_, e) => {
    themes.push(e as never)
    return { value: { isDrawn: true, requestId: 't' } as never }
  })
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('agent.list', () => ({ value: [] as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(themes.at(-1)?.colors).toBeUndefined()

  stored = { colors: { palette: 'slate', contrast: 'normal' } }
  await clock.advance(2500)
  expect(themes.at(-1)?.colors).toBeDefined()

  const count = themes.length
  await clock.advance(5000)
  expect(themes.length).toBe(count)
})

test('a hidden tool row draws nothing and a failed one still draws', async ($, on) => {
  on('store.get', () => ({ value: { readability: { toolShow: 'hide' } } as never }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 't' } as never }))
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('agent.list', () => ({ value: [] as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine row</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const row = { tool_use_id: 'u1', tool: 'Bash', input: { command: 'ls' }, isRunning: false, isErrored: false, isInterrupted: false }
  const hidden = await $.ui.mount({ plugin: 'knobs', component: 'ToolUse', surface: 'desktop', props: row } as never)
  expect(await hidden.find({ type: 'Text' })).toBeUndefined()
  await hidden.unmount()

  const failed = await $.ui.mount({ plugin: 'knobs', component: 'ToolUse', surface: 'desktop', props: { ...row, isErrored: true } } as never)
  expect((await failed.find({ type: 'Text' }))?.text).toBe('engine row')
  await failed.unmount()
})

test('/knobs-find opens a bar above the message box that counts, steps and closes', async ($, on) => {
  // The test kit has no transcript to scroll, so each jump's attempt is read from its log line.
  const tried: string[] = []
  on('session.messages', () => ({
    value: [
      { role: 'user', uuid: 'u1', text: 'find the needle', toolUses: [] },
      { role: 'assistant', uuid: 'a1', text: 'a needle here and a needle there', toolUses: [] },
    ] as never,
  }))
  on('ui.log', (_, e) => {
    const id = /scroll to (\S+):/.exec(e.text)?.[1]
    if (id) tried.push(id)
    return { value: undefined as never }
  })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  on('command.run', () => ({ text: '' }) as never)

  await $.command.run({ command: 'knobs-find', args: 'needle' } as never)
  const band = {
    plugin: 'knobs',
    component: 'AbovePrompt',
    surface: 'desktop',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 100, scroll: { offset: 0, bodyRows: 19 }, view: {} },
  }
  const ui = await $.ui.mount(band as never)
  expect((await ui.find({ type: 'Text', text: /of 3/ }))?.text).toBe('1 of 3')
  expect((await ui.find({ type: 'Text', text: /^You: / }))?.text).toContain('needle')
  await ui.press({ key: 'next' })
  expect((await ui.find({ type: 'Text', text: /of 3/ }))?.text).toBe('2 of 3')
  await ui.press({ key: 'prev' })
  await ui.press({ key: 'prev' })
  expect((await ui.find({ type: 'Text', text: /of 3/ }))?.text).toBe('3 of 3')
  expect(tried).toEqual(['u1', 'a1', 'u1', 'a1'])
  // Typing is kept when the band redraws for another reason.
  await ui.input({ key: 'q', text: 'nee', kind: 'change' } as never)
  await ui.press({ key: 'next' })
  expect((await ui.find({ type: 'Input', key: 'q' }))?.props.value).toBe('nee')
  await ui.press({ key: 'close' })
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('the right-click menu offers find, with the selected text when there is one', async ($, on) => {
  const menu = await $.ui.mount({ plugin: 'knobs', component: 'ContextMenu', surface: 'desktop', props: { selection: { text: 'palette  picker' } } } as never)
  expect((await menu.find({ type: 'Button' }))?.text).toContain('Find in session')
  expect((await menu.find({ type: 'Text', text: /palette picker/ }))?.text).toBe('palette picker')
  await menu.unmount()
})

test('the right-click menu opens the Knobs settings', async ($, on) => {
  const opened: string[] = []
  on('ui.open', (_, e) => {
    opened.push((e as { id: string }).id)
    return { value: { isPlaced: true } as never }
  })
  const menu = await $.ui.mount({ plugin: 'knobs', component: 'ContextMenu', surface: 'desktop', props: {} } as never)
  await menu.press({ key: 'knobs-settings' })
  expect(opened).toEqual(['knobs'])
  await menu.unmount()
})

test('a message row shows its time from the transcript', async ($, on) => {
  const uuid = '936caa39-f451-4c3d-b679-e384d754ea7b'
  const line = `{"type":"user","message":{"role":"user","content":"hi"},"uuid":"${uuid}","timestamp":"2026-12-18T10:44:45.794Z"}\n`
  const clock = mock.clock(on, { now: Date.parse('2026-12-18T12:00:00.000Z') })
  on('store.get', () => ({ value: { readability: { timestamps: 'both' } } as never }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 't' } as never }))
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('agent.list', () => ({ value: [] as never }))
  on('session.info', () => ({ value: { transcriptPath: 'C:/t.jsonl' } as never }))
  on('fs.stat', () => ({ value: { size: line.length } as never }))
  on('fs.read', () => ({ value: line as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{(e.props as { text: string }).text}</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await clock.advance(10)
  const ui = await $.ui.mount({ plugin: 'knobs', component: 'UserMessage', requestId: uuid, surface: 'desktop', props: { text: 'hi', origin: { kind: 'composer' }, isExpanded: false } } as never)
  const d = new Date(Date.parse('2026-12-18T10:44:45.794Z'))
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  // The desktop draws a prompt as its text alone: the time joins it, in subscript digits.
  expect((await ui.find({ type: 'Text', text: /^hi/ }))?.text).toBe(`hi\n\n${subscript(hm)}`)
  await ui.unmount()
  const term = await $.ui.mount({ plugin: 'knobs', component: 'UserMessage', requestId: uuid, surface: 'terminal', props: { text: 'hi', origin: { kind: 'composer' }, isExpanded: false } } as never)
  expect((await term.find({ type: 'Text', text: hm }))?.text).toBe(hm)
  await term.unmount()
})

test('long code in a reply folds to its first lines and opens with a button', async ($, on) => {
  on('store.get', () => ({ value: { readability: { codeShow: 'fold' } } as never }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 't' } as never }))
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('agent.list', () => ({ value: [] as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{(e.props as { text: string }).text}</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const code = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join('\n')
  const text = `Here:\n\`\`\`ts\n${code}\n\`\`\`\nDone.`
  const props = { text, isFirstOfReply: true }
  const ui = await $.ui.mount({ plugin: 'knobs', component: 'AssistantMessage', requestId: 'msg_A-t0', surface: 'desktop', props } as never)
  const shown = (await ui.find({ type: 'Text', text: /Here/ }))?.text ?? ''
  expect(shown).toContain('line 6\n...')
  expect(shown).not.toContain('line 7\n')
  expect(shown).toContain('*14 more lines*')
  await ui.press({ key: 'code' })
  expect((await ui.find({ type: 'Text', text: /Here/ }))?.text).toBe(text)
  await ui.unmount()

  const short = await $.ui.mount({ plugin: 'knobs', component: 'AssistantMessage', requestId: 'msg_B-t0', surface: 'desktop', props: { text: 'a\n```\nb\n```', isFirstOfReply: true } } as never)
  expect(await short.find({ type: 'Button' })).toBeUndefined()
  await short.unmount()
})

test('the play button steps through every sound of the set', async ($, on) => {
  const played: string[] = []
  on('store.get', () => ({ value: undefined as never }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 't' } as never }))
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('agent.list', () => ({ value: [] as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('audio.play', (_, e) => {
    played.push((e.clip as { asset: string }).asset)
    return { value: undefined as never }
  })
  on('process.run', (_, e) => {
    played.push(/sounds\/[a-z]+/.exec(String((e as unknown as { argv: string[] }).argv.at(-1)))![0])
    return { value: { exitCode: 0, stdout: '', stderr: '' } as never }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  for (let i = 0; i < 5; i++) await ui.press({ key: 'alerts.test.c' })
  expect(played.map(p => p.replace(/(-\d+)?\.wav$/, ''))).toEqual(['sounds/done', 'sounds/input', 'sounds/agent', 'sounds/failed', 'sounds/done'])
  await ui.unmount()
})
