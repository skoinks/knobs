import { atom, read } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Alerts } from '../types'
import { DEFAULTS } from './readable'

// Each file that reads a value declares its atom; register.tsx declares the same settings.
const settings = atom({ plugin: 'knobs', key: 'settings' } as const, DEFAULTS, { shape: 'settings-16' })

export type AlertKind = 'done' | 'input' | 'agent' | 'failed'

/** Every sound of a set, in the order the pane's play button steps through them, with its name there. */
export const KINDS: { kind: AlertKind; name: string }[] = [
  { kind: 'done', name: 'Finished' },
  { kind: 'input', name: 'Needs input' },
  { kind: 'agent', name: 'Subagent done' },
  { kind: 'failed', name: 'Failed' },
]

// Synthesized tactile sounds (scripts/make-sounds.mjs), as PCM WAV.
// The subtle set (taps) sits in sounds/, the louder set (wood) in sounds/wood/.
export function soundFor(a: Alerts, kind: AlertKind): string {
  return a.set === 'wood' ? `sounds/wood/${kind}.wav` : `sounds/${kind}.wav`
}

// Alerts closer together than this play once: a subagent's end and the turn it wakes come together.
// Needs-input keeps its own gap, so a prompt right after another alert is still heard.
const GAP_MS = 1500
let last = -Infinity
let lastInput = -Infinity

export function wants(a: Alerts, kind: AlertKind): boolean {
  if (kind === 'input') return true
  if (a.when === 'input') return false
  if (kind === 'agent') return a.when === 'all'
  return true
}

export function gain(a: Alerts): number {
  return Number(a.volume) / 100
}

// On Windows, sounds play through the system WAV player in a hidden PowerShell. It has no volume
// control, so each sound ships pre-mixed per volume step (done-25.wav and so on).
const ON_WINDOWS = /^[a-zA-Z]:[\\/]/
const LEVELS = [10, 25, 50, 75, 100] as const

/** The clip mixed at the volume step nearest `volume` (0 to 1). */
export function levelAsset(asset: string, volume: number): string {
  const want = Math.round(Math.min(1, Math.max(0, volume)) * 100)
  const level = LEVELS.reduce((best, l) => (Math.abs(l - want) < Math.abs(best - want) ? l : best))
  return level === 100 ? asset : asset.replace(/\.wav$/, `-${level}.wav`)
}

export function windowsPlayer(file: string): string[] {
  const path = file.replace(/'/g, "''")
  const script = `(New-Object System.Media.SoundPlayer '${path}').PlaySync()`
  return ['powershell.exe', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script]
}

/** Plays one of the mod's sounds at a volume from 0 to 1. */
export async function playSound($: EngineInterface, asset: string, volume: number): Promise<void> {
  try {
    if (ON_WINDOWS.test($.plugin.root)) {
      await $.process.run(windowsPlayer(`${$.plugin.root}/${levelAsset(asset, volume)}`), { timeoutMs: 10000 })
    } else {
      await $.audio.play({ asset }, { gain: volume })
    }
  } catch (error) {
    $.ui.log(`knobs: sound not played: ${String(error)}`)
  }
}

/** Whether the Claude window is not focused. Where the app does not say, counts as away. */
async function isAway($: EngineInterface): Promise<boolean> {
  try {
    const { value } = await $.state.get({ plugin: 'engine', key: 'focus' } as const)
    return value !== 'focused'
  } catch {
    return true
  }
}

/** Whether a program runs this session (`claude -p`, the Agent SDK) and no app or terminal draws it. */
async function isUnattended($: EngineInterface): Promise<boolean> {
  try {
    if ((await $.session.surfaces()).length > 0) return false
    // The app's own sessions can be undrawn too: only the SDK's label or a parent session marks a program's run.
    const entry = await $.env.get('CLAUDE_CODE_ENTRYPOINT')
    return entry?.startsWith('sdk') === true || (await $.env.get('CLAUDECODE')) !== undefined
  } catch {
    return false
  }
}

/** Plays the sound for one event, as the settings ask. */
export async function alert($: EngineInterface, kind: AlertKind): Promise<void> {
  const a = (await read($, settings)).alerts
  if (!wants(a, kind) || a.mode === 'off' || (await isUnattended($))) return
  const now = await $.clock.now()
  if (kind === 'input') {
    if (now - lastInput < GAP_MS) return
    lastInput = now
  } else {
    if (now - last < GAP_MS) return
    last = now
  }
  if (a.mode === 'on' || (a.mode === 'away' && (await isAway($)))) void playSound($, soundFor(a, kind), gain(a))
}

/** Plays one sound at the given settings' volume: a volume change, or the Test button. */
export async function preview($: EngineInterface, a: Alerts, kind: AlertKind = 'done'): Promise<void> {
  if (a.mode === 'off') return
  void playSound($, soundFor(a, kind), gain(a))
}
