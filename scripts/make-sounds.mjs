// Synthesize the knobs alert sounds: tiny unpitched taps, like tactile feedback.
//
// Each tap is a few milliseconds of band-passed noise with a fast decay, a heavily
// damped body (too short to hear as a note) and a little air on top.
// Sounds differ by color and length, never by pitch.
// Writes mods/knobs/sounds/<name>.wav plus -10/-25/-50/-75 volume copies,
// and the same for the Louder (wood) set under sounds/wood/.
//
//     node scripts/make-sounds.mjs [--preview out.wav]
//
// Plain Node, no packages.

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SR = 44100
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'mods', 'knobs', 'sounds')
const LEVELS = [10, 25, 50, 75]

// ---- Random numbers: seeded, so a run always makes the same files. ----

export function seeded(seed) {
  let s = seed >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  let spare = null
  const normal = () => {
    if (spare !== null) {
      const v = spare
      spare = null
      return v
    }
    let u = 0
    while (u === 0) u = next()
    const r = Math.sqrt(-2 * Math.log(u))
    const a = 2 * Math.PI * next()
    spare = r * Math.sin(a)
    return r * Math.cos(a)
  }
  return {
    standardNormal: n => Float64Array.from({ length: n }, normal),
    uniform: (lo, hi) => lo + (hi - lo) * next(),
  }
}

// ---- Complex numbers, for filter design. ----

const C = (re, im = 0) => ({ re, im })
const add = (a, b) => C(a.re + b.re, a.im + b.im)
const sub = (a, b) => C(a.re - b.re, a.im - b.im)
const mul = (a, b) => C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re)
const div = (a, b) => {
  const d = b.re * b.re + b.im * b.im
  return C((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d)
}
const scale = (a, k) => C(a.re * k, a.im * k)
const csqrt = a => {
  const m = Math.hypot(a.re, a.im)
  const re = Math.sqrt((m + a.re) / 2)
  const im = Math.sqrt((m - a.re) / 2)
  return C(re, a.im < 0 ? -im : im)
}
const prod = xs => xs.reduce(mul, C(1))

// ---- Butterworth design as second-order sections (same steps as scipy.signal.butter). ----

function butter(order, freq, type) {
  const fs = 2
  const wn = [].concat(freq).map(f => 2 * fs * Math.tan((Math.PI * (2 * f / SR)) / fs))
  let z = []
  let p = []
  for (let m = -order + 1; m < order; m += 2) {
    const a = (Math.PI * m) / (2 * order)
    p.push(C(-Math.cos(a), -Math.sin(a)))
  }
  let k = 1
  const degree = p.length - z.length
  if (type === 'low') {
    z = z.map(x => scale(x, wn[0]))
    p = p.map(x => scale(x, wn[0]))
    k *= wn[0] ** degree
  } else if (type === 'high') {
    const w = C(wn[0])
    k *= div(prod(z.map(x => scale(x, -1))), prod(p.map(x => scale(x, -1)))).re
    z = [...z.map(x => div(w, x)), ...Array.from({ length: degree }, () => C(0))]
    p = p.map(x => div(w, x))
  } else {
    const wo = C(Math.sqrt(wn[0] * wn[1]))
    const bw = wn[1] - wn[0]
    const split = xs =>
      xs.flatMap(x => {
        const l = scale(x, bw / 2)
        const r = csqrt(sub(mul(l, l), mul(wo, wo)))
        return [add(l, r), sub(l, r)]
      })
    z = [...split(z), ...Array.from({ length: degree }, () => C(0))]
    p = split(p)
    k *= bw ** degree
  }
  // bilinear transform
  const fs2 = C(2 * fs)
  const dz = p.length - z.length
  k *= div(prod(z.map(x => sub(fs2, x))), prod(p.map(x => sub(fs2, x)))).re
  z = [...z.map(x => div(add(fs2, x), sub(fs2, x))), ...Array.from({ length: dz }, () => C(-1))]
  p = p.map(x => div(add(fs2, x), sub(fs2, x)))
  return sections(z, p, k)
}

// Pair conjugate poles (and the real zeros) into biquads; the gain goes on the first.
function sections(z, p, k) {
  const upper = p.filter(x => x.im > 1e-12)
  const real = p.filter(x => Math.abs(x.im) <= 1e-12).map(x => x.re)
  const dens = upper.map(x => [1, -2 * x.re, x.re * x.re + x.im * x.im])
  for (let i = 0; i < real.length; i += 2) dens.push([1, -(real[i] + real[i + 1]), real[i] * real[i + 1]])
  const zs = z.map(x => x.re).sort((a, b) => a - b)
  return dens.map((a, i) => {
    const [z1, z2] = [zs[2 * i], zs[2 * i + 1]]
    const g = i === 0 ? k : 1
    return { b: [g, -g * (z1 + z2), g * z1 * z2], a }
  })
}

// Direct form II transposed, like scipy.signal.lfilter.
function lfilter(b, a, x) {
  const n = Math.max(b.length, a.length)
  const B = Array.from({ length: n }, (_, i) => (b[i] ?? 0) / a[0])
  const A = Array.from({ length: n }, (_, i) => (a[i] ?? 0) / a[0])
  const d = new Float64Array(n)
  const y = new Float64Array(x.length)
  for (let i = 0; i < x.length; i++) {
    const v = x[i]
    const out = B[0] * v + d[0]
    for (let j = 1; j < n; j++) d[j - 1] = B[j] * v + (j < n - 1 ? d[j] : 0) - A[j] * out
    y[i] = out
  }
  return y
}

const sosfilt = (sos, x) => sos.reduce((y, s) => lfilter(s.b, s.a, y), x)
const band = (x, lo, hi) => sosfilt(butter(2, [lo, hi], 'band'), x)

// ---- Array helpers. ----

const linspace = (from, to, n) => {
  const step = (to - from) / (n - 1)
  return Float64Array.from({ length: n }, (_, i) => (i === n - 1 && n > 1 ? to : i * step + from))
}
const peak = x => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
const lastAbove = (x, level) => {
  for (let i = x.length - 1; i >= 0; i--) if (Math.abs(x[i]) > level) return i
  return -1
}
const hanning = m => Float64Array.from({ length: m }, (_, i) => 0.5 + 0.5 * Math.cos((Math.PI * (1 - m + 2 * i)) / (m - 1)))
const fadeIn = (x, a) => {
  const ramp = linspace(0, Math.PI / 2, a)
  for (let i = 0; i < a; i++) x[i] *= Math.sin(ramp[i]) ** 2
}

// Level by loudness of the audible part, never past ceilingDb peak.
function level(x, rmsDb, ceilingDb) {
  const gate = peak(x) * 0.05
  const loud = x.filter(v => Math.abs(v) > gate)
  const rms = Math.sqrt(loud.reduce((s, v) => s + v * v, 0) / loud.length)
  const y = x.map(v => (v / rms) * 10 ** (rmsDb / 20))
  const g = Math.min(1, 10 ** (ceilingDb / 20) / peak(y))
  return y.map(v => v * g)
}

/** Mix [offset seconds, signal, gain] into one buffer. */
function place(parts, length) {
  const out = new Float64Array(Math.trunc(length * SR))
  for (const [at, x, g] of parts) {
    const i = Math.trunc(at * SR)
    const k = Math.min(x.length, out.length - i)
    for (let j = 0; j < k; j++) out[i + j] += g * x[j]
  }
  return out
}

// ---- Subtle set: unpitched noise taps. ----

/** Two-pole resonator at freq Hz, decaying by 1/e every tau seconds. */
function resonator(x, freq, tau) {
  const r = Math.exp(-1 / (tau * SR))
  const w = (2 * Math.PI * freq) / SR
  return lfilter([1 - r], [1, -2 * r * Math.cos(w), r * r], x)
}

/** One tap. body: [freq, tau seconds, gain], kept short so it has no pitch. */
function tap(rng, decayMs, lo, hi, { body, air = 0, attackMs = 0.8, length = 0.1 } = {}) {
  const n = Math.trunc(length * SR)
  const env = Float64Array.from({ length: n }, (_, i) => Math.exp(-(i / SR) / (decayMs / 1000)))
  fadeIn(env, Math.max(2, Math.trunc((attackMs / 1000) * SR)))
  const noise = rng.standardNormal(n)
  const bp = band(noise, lo, hi)
  let x = bp.map((v, i) => v * env[i])
  if (body) {
    const [f, tau, g] = body
    const y = resonator(noise.map((v, i) => v * env[i]), f, tau)
    const [py, px] = [peak(y), peak(x)]
    x = x.map((v, i) => v + ((g * y[i]) / py) * px)
  }
  if (air) {
    const h = sosfilt(butter(2, 7000, 'high'), noise)
    const [px, ph] = [peak(x), peak(h)]
    x = x.map((v, i) => v + (air * h[i] * Math.exp(-(i / SR) / (decayMs / 2000)) * px) / ph)
  }
  return x
}

function finish(x, rmsDb, hp = 250) {
  x = sosfilt(butter(2, hp, 'high'), x)
  x = x.slice(0, lastAbove(x, peak(x) * 0.003) + Math.trunc(0.005 * SR))
  const fade = Math.min(x.length, Math.trunc(0.005 * SR))
  const ramp = linspace(1, 0, fade)
  for (let i = 0; i < fade; i++) x[x.length - fade + i] *= ramp[i]
  return level(x, rmsDb, -6)
}

// A single soft tap of a fingertip on a wooden desk.
const done = rng => finish(tap(rng, 6, 500, 3200, { body: [850, 0.0015, 0.5], air: 0.08 }), -30)

// Two identical light taps.
const input = rng => {
  const t = () => tap(rng, 5, 500, 3000, { body: [800, 0.0015, 0.4], air: 0.07 })
  const first = t()
  return finish(place([[0, first, 1.0], [0.09, t(), 0.8]], 0.2), -30)
}

// The faintest high tick, like a fingernail on paper.
const agent = rng => finish(tap(rng, 2.5, 1500, 6500, { air: 0.15, attackMs: 0.5, length: 0.04 }), -35, 600)

// A muffled thump, a palm set down on a cushion.
const failed = rng =>
  finish(tap(rng, 14, 300, 1800, { body: [380, 0.002, 0.6], air: 0.04, attackMs: 2.5, length: 0.15 }), -29)

// ---- Louder set: small tuned resonances (wooden latch, knock, pencil, thud). ----

/** Two-pole resonator ringing at freq Hz, decaying by 1/e every tau seconds. */
function woodResonator(x, freq, tau) {
  const r = Math.exp(-1 / (tau * SR))
  const w = (2 * Math.PI * freq) / SR
  const b = [(1 - r) * Math.sqrt(1 - 2 * r * Math.cos(2 * w) + r * r)]
  return lfilter(b, [1, -2 * r * Math.cos(w), r * r], x)
}

/** One strike. modes: [freq, tau, gain] per resonance. attackMs fades the onset in like a soft mallet. */
function woodHit(rng, modes, { contactMs = 2.0, contactLp = 3000, contactMix = 0.15, length = 0.25, attackMs = 3.0 } = {}) {
  const n = Math.trunc(length * SR)
  let burst = new Float64Array(n)
  const m = Math.max(8, Math.trunc((contactMs / 1000) * SR))
  const noise = rng.standardNormal(m)
  const win = hanning(m)
  for (let i = 0; i < m; i++) burst[i] = noise[i] * win[i]
  burst = sosfilt(butter(4, contactLp, 'low'), burst)
  let body = new Float64Array(n)
  for (const [f, t, g] of modes) {
    const y = woodResonator(burst, f * rng.uniform(0.99, 1.01), t)
    body = body.map((v, i) => v + g * y[i])
  }
  const x = body.map((v, i) => v + contactMix * burst[i])
  fadeIn(x, Math.trunc((attackMs / 1000) * SR))
  return x
}

function woodFinish(x, rmsDb, hp = 220, lp = 6000) {
  x = sosfilt(butter(2, hp, 'high'), x)
  x = sosfilt(butter(2, lp, 'low'), x)
  const tail = Math.trunc(0.03 * SR)
  const ramp = linspace(1, 0, tail)
  for (let i = 0; i < tail; i++) x[x.length - tail + i] *= ramp[i] ** 2
  x = x.slice(0, lastAbove(x, peak(x) * 0.002) + Math.trunc(0.01 * SR))
  return level(x, rmsDb, -3)
}

// Small hardwood tap: the "done" latch, click then a softer lower clock.
const woodDone = rng => {
  const click = woodHit(rng, [[1000, 0.010, 1.0], [2500, 0.004, 0.2]], { contactMs: 4.0, contactLp: 1800, contactMix: 0.03, attackMs: 2.5 })
  const clock = woodHit(rng, [[700, 0.018, 1.0], [1700, 0.006, 0.2]], { contactMs: 6.0, contactLp: 1400, contactMix: 0.03, attackMs: 3.5 })
  return woodFinish(place([[0, click, 0.45], [0.06, clock, 1.0]], 0.3), -30, 220, 2800)
}

// Knuckle knock-knock on a desk: muffled mid body, no ring.
const woodInput = rng => {
  const knock = () => woodHit(rng, [[400, 0.018, 1.0], [920, 0.008, 0.3]], { contactMs: 9.0, contactLp: 900, contactMix: 0.05, attackMs: 4.5 })
  const first = knock()
  return woodFinish(place([[0, first, 1.0], [0.14, knock(), 0.8]], 0.35), -28, 240, 2200)
}

// Pencil tick on paper: tiny and light.
const woodAgent = rng => {
  const tick = woodHit(rng, [[1500, 0.005, 1.0], [3200, 0.002, 0.25]], { contactMs: 2.5, contactLp: 2800, contactMix: 0.05, length: 0.08, attackMs: 1.8 })
  return woodFinish(tick, -34, 400, 3500)
}

// Dull thud, like a closed book set down on felt.
const woodFailed = rng => {
  const thud = woodHit(rng, [[290, 0.026, 1.0], [620, 0.010, 0.35]], { contactMs: 12.0, contactLp: 600, contactMix: 0.05, length: 0.3, attackMs: 6.0 })
  return woodFinish(thud, -27, 200, 1600)
}

// Each set: folder under sounds/ ('' for the default) and its four sounds.
const SETS = {
  '': { done, input, agent, failed },
  wood: { done: woodDone, input: woodInput, agent: woodAgent, failed: woodFailed },
}

/** Every sound of every set, each set from a fresh rng. */
export function build(rngFor = () => seeded(7)) {
  const out = {}
  for (const [folder, sounds] of Object.entries(SETS)) {
    const rng = rngFor(folder)
    out[folder] = {}
    for (const [name, make] of Object.entries(sounds)) out[folder][name] = make(rng)
  }
  return out
}

// Round half to even, like numpy.
const roundEven = v => {
  const r = Math.round(v)
  return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r
}

export function wav(x) {
  const buf = Buffer.alloc(44 + x.length * 2)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + x.length * 2, 4)
  buf.write('WAVEfmt ', 8)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(SR, 24)
  buf.writeUInt32LE(SR * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(x.length * 2, 40)
  x.forEach((v, i) => buf.writeInt16LE(Math.min(32767, Math.max(-32768, roundEven(v * 32767))), 44 + i * 2))
  return buf
}

export function writeAll(sets, root = OUT) {
  for (const [folder, sounds] of Object.entries(sets)) {
    const dir = join(root, folder)
    mkdirSync(dir, { recursive: true })
    for (const [name, x] of Object.entries(sounds)) {
      writeFileSync(join(dir, `${name}.wav`), wav(x))
      for (const l of LEVELS) writeFileSync(join(dir, `${name}-${l}.wav`), wav(x.map(v => (v * l) / 100)))
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sets = build()
  writeAll(sets)
  const at = process.argv.indexOf('--preview')
  if (at > 0) {
    const gap = new Float64Array(Math.trunc(0.7 * SR))
    const parts = Object.values(sets['']).flatMap(x => [x, gap])
    const all = new Float64Array(parts.reduce((n, x) => n + x.length, 0))
    let i = 0
    for (const x of parts) all.set(x, (i += x.length) - x.length)
    writeFileSync(process.argv[at + 1], wav(all))
  }
}
