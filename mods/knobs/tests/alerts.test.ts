import { expect, mock, test } from 'claude-code/testing'

import { levelAsset, soundFor, wants, windowsPlayer } from '../hooks/alerts'
import { DEFAULTS, withDefaults } from '../hooks/readable'

type Played = { asset: string; gain?: number }

// Nothing plays in tests: audio.play is answered here.
type On = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[1]

function rig(on: On, stored: unknown) {
  const clock = mock.clock(on, { now: 100000 })
  const played: Played[] = []
  const notes: string[] = []
  on('store.get', () => ({ value: stored as never }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 't' } as never }))
  on('command.register', () => ({ value: { command: 'knobs' } as never }))
  on('agent.list', () => ({ value: [] as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  // Where the tests run decides the route: Windows plays through PowerShell, elsewhere through audio.play.
  on('audio.play', (_, e) => {
    played.push({ asset: (e.clip as { asset: string }).asset, gain: e.gain })
    return { value: undefined as never }
  })
  on('process.run', (_, e) => {
    const script = String((e as unknown as { argv: string[] }).argv.at(-1))
    const [, name, level] = /sounds\/([a-z]+)(?:-(\d+))?\.wav/.exec(script) ?? []
    played.push({ asset: `sounds/${name}.wav`, gain: Number(level ?? 100) / 100 })
    return { value: { exitCode: 0, stdout: '', stderr: '' } as never }
  })
  on('ui.notify', (_, e) => {
    notes.push(e.text)
    return { value: { isSent: true, channel: 'client' } as never }
  })
  on('turn.complete', (_, e) => ({ text: (e as { answer?: string }).answer } as never))
  on('agent.report', () => ({}) as never)
  return { clock, played, notes }
}

const MAIN_DONE = { answer: 'ok', durationMs: 1, isAborted: false, turnId: 'm1', reason: 'answer' }

test('a finished turn plays the done sound at the set volume', async ($, on) => {
  const { clock, played } = rig(on, { alerts: { volume: '75' } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.complete(MAIN_DONE as never)
  await clock.advance(10)
  expect(played).toEqual([{ asset: 'sounds/done.wav', gain: 0.75 }])
})

test('alerts close together play once', async ($, on) => {
  const { clock, played } = rig(on, undefined)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.complete(MAIN_DONE as never)
  await clock.advance(10)
  await $.turn.complete({ ...MAIN_DONE, turnId: 'm2', reason: 'error' } as never)
  await clock.advance(10)
  expect(played).toHaveLength(1)
  await clock.advance(2000)
  await $.turn.complete({ ...MAIN_DONE, turnId: 'm3', reason: 'error' } as never)
  await clock.advance(10)
  expect(played.at(-1)?.asset).toBe('sounds/failed.wav')
})


test('needs-input-only skips finished turns and subagents', async () => {
  const a = { ...DEFAULTS.alerts, when: 'input' as const }
  expect(wants(a, 'done')).toBe(false)
  expect(wants(a, 'agent')).toBe(false)
  expect(wants(a, 'input')).toBe(true)
  expect(wants({ ...a, when: 'turns' }, 'agent')).toBe(false)
  expect(wants({ ...a, when: 'turns' }, 'failed')).toBe(true)
})

test('on Windows a sound plays through the WAV player, hidden, pre-mixed at the nearest volume step', async () => {
  const argv = windowsPlayer("E:/mods/my'knobs/sounds/done-50.wav")
  expect(argv.slice(0, 5)).toEqual(['powershell.exe', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden'])
  expect(argv[6]).toBe("(New-Object System.Media.SoundPlayer 'E:/mods/my''knobs/sounds/done-50.wav').PlaySync()")
  expect(levelAsset('sounds/done.wav', 0.5)).toBe('sounds/done-50.wav')
  expect(levelAsset('sounds/done.wav', 1)).toBe('sounds/done.wav')
  expect(levelAsset('sounds/input.wav', 0.3)).toBe('sounds/input-25.wav')
  expect(levelAsset('sounds/wood/agent.wav', 0.1)).toBe('sounds/wood/agent-10.wav')
})

test('the sound set picks the folder', () => {
  expect(soundFor(DEFAULTS.alerts, 'done')).toBe('sounds/done.wav')
  expect(soundFor({ ...DEFAULTS.alerts, set: 'wood' }, 'failed')).toBe('sounds/wood/failed.wav')
})
test('a needs-input alert right after another alert still plays', async ($, on) => {
  const { clock, played } = rig(on, undefined)
  on('classic.PermissionRequest', (_, e) => e as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.complete(MAIN_DONE as never)
  await clock.advance(10)
  await $.classic.PermissionRequest({ hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: {} } as never)
  await clock.advance(10)
  expect(played.map(p => p.asset)).toEqual(['sounds/done.wav', 'sounds/input.wav'])
})

test('sounds only when away: quiet while the window has focus, heard once it does not', async ($, on) => {
  let focus = 'focused'
  const { clock, played } = rig(on, { alerts: { mode: 'away' } })
  on('state.get', { plugin: 'engine', key: 'focus' } as never, () => ({ value: { value: focus } as never }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.complete(MAIN_DONE as never)
  await clock.advance(10)
  expect(played).toHaveLength(0)
  focus = 'blurred'
  await clock.advance(2000)
  await $.turn.complete({ ...MAIN_DONE, turnId: 'm2' } as never)
  await clock.advance(10)
  expect(played).toHaveLength(1)
})


test('older sound settings carry over', () => {
  expect(withDefaults({ alerts: { sound: true, notify: false } }).alerts.mode).toBe('on')
  expect(withDefaults({ alerts: { sound: 'always', notify: 'app' } }).alerts.mode).toBe('on')
  expect(withDefaults({ alerts: { sound: 'away', notify: 'off' } }).alerts.mode).toBe('away')
  expect(withDefaults({ alerts: { sound: false, notify: 'always' } }).alerts.mode).toBe('off')
  expect(withDefaults({ alerts: { mode: 'popup' } }).alerts.mode).toBe('on')
})

test('sounds off plays nothing', async ($, on) => {
  const { clock, played } = rig(on, { alerts: { mode: 'off' } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.complete(MAIN_DONE as never)
  await clock.advance(10)
  expect(played).toHaveLength(0)
})

test('a run started by a program is silent, an undrawn app session is not', async ($, on) => {
  let surfaces: string[] = []
  let env: Record<string, string> = { CLAUDE_CODE_ENTRYPOINT: 'sdk-py' }
  const { clock, played } = rig(on, undefined)
  on('session.surfaces', () => ({ value: surfaces as never }))
  on('env.get', (_, e) => ({ value: env[e.name] as never }))
  await $.session.start({ cwd: '/', surface: null, isInteractive: false })
  const finish = async (turnId: string) => {
    await clock.advance(2000)
    await $.turn.complete({ ...MAIN_DONE, turnId } as never)
    await clock.advance(10)
    return played.length
  }
  expect(await finish('m1')).toBe(0)
  env = { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop', CLAUDECODE: '1' }
  expect(await finish('m2')).toBe(0)
  env = { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }
  expect(await finish('m3')).toBe(1)
  surfaces = ['desktop']
  env = { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop', CLAUDECODE: '1' }
  expect(await finish('m4')).toBe(2)
})
