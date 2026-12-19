"""Synthesize the knobs alert sounds: tiny unpitched taps, like tactile feedback.

Each tap is a few milliseconds of band-passed noise with a fast decay, a heavily
damped body (too short to hear as a note) and a little air on top.
Sounds differ by color and length, never by pitch.
Writes mods/knobs/sounds/<name>.wav plus -10/-25/-50/-75 volume copies,
and the same for the Wood set under sounds/wood/.

    python scripts/make_sounds.py [--preview out.wav]
"""
import sys
import wave
from pathlib import Path

import numpy as np
from scipy import signal

SR = 44100
OUT = Path(__file__).resolve().parent.parent / 'mods' / 'knobs' / 'sounds'
LEVELS = (10, 25, 50, 75)
rng = np.random.default_rng(7)


def band(x, lo, hi):
    return signal.sosfilt(signal.butter(2, [lo, hi], 'band', fs=SR, output='sos'), x)


def resonator(x, freq, tau):
    """Two-pole resonator at freq Hz, decaying by 1/e every tau seconds."""
    r = np.exp(-1.0 / (tau * SR))
    w = 2 * np.pi * freq / SR
    return signal.lfilter([1 - r], [1, -2 * r * np.cos(w), r * r], x)


def tap(decay_ms, lo, hi, body=None, air=0.0, attack_ms=0.8, length=0.1):
    """One tap. body: (freq, tau seconds, gain), kept short so it has no pitch."""
    n = int(length * SR)
    t = np.arange(n) / SR
    env = np.exp(-t / (decay_ms / 1000))
    a = max(2, int(attack_ms / 1000 * SR))
    env[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    noise = rng.standard_normal(n)
    x = band(noise, lo, hi) * env
    if body:
        f, tau, g = body
        y = resonator(noise * env, f, tau)
        x += g * y / np.abs(y).max() * np.abs(x).max()
    if air:
        h = signal.sosfilt(signal.butter(2, 7000, 'high', fs=SR, output='sos'), noise)
        x += air * h * np.exp(-t / (decay_ms / 2000)) * np.abs(x).max() / np.abs(h).max()
    return x


def place(parts, length):
    """Mix (offset seconds, signal, gain) into one buffer."""
    out = np.zeros(int(length * SR))
    for at, x, g in parts:
        i = int(at * SR)
        k = min(len(x), len(out) - i)
        out[i:i + k] += g * x[:k]
    return out


def finish(x, rms_db, hp=250):
    x = signal.sosfilt(signal.butter(2, hp, 'high', fs=SR, output='sos'), x)
    keep = np.nonzero(np.abs(x) > np.abs(x).max() * 0.003)[0][-1] + int(0.005 * SR)
    x = x[:keep]
    fade = min(len(x), int(0.005 * SR))
    x[-fade:] *= np.linspace(1, 0, fade)
    # level by loudness of the audible part, never past -6 dBFS peak
    loud = x[np.abs(x) > np.abs(x).max() * 0.05]
    x = x / np.sqrt((loud ** 2).mean()) * 10 ** (rms_db / 20)
    return x * min(1, 10 ** (-6 / 20) / np.abs(x).max())


# A single soft tap of a fingertip on a wooden desk.
def done():
    return finish(tap(6, 500, 3200, body=(850, 0.0015, 0.5), air=0.08), -30)


# Two identical light taps.
def input_():
    t = lambda: tap(5, 500, 3000, body=(800, 0.0015, 0.4), air=0.07)
    return finish(place([(0, t(), 1.0), (0.09, t(), 0.8)], 0.2), -30)


# The faintest high tick, like a fingernail on paper.
def agent():
    return finish(tap(2.5, 1500, 6500, air=0.15, attack_ms=0.5, length=0.04), -35, hp=600)


# A muffled thump, a palm set down on a cushion.
def failed():
    return finish(tap(14, 300, 1800, body=(380, 0.002, 0.6), air=0.04, attack_ms=2.5, length=0.15), -29)


# ---- Wood set: small tuned resonances (wooden latch, knock, pencil, thud). ----


def wood_resonator(x, freq, tau):
    """Two-pole resonator ringing at freq Hz, decaying by 1/e every tau seconds."""
    r = np.exp(-1.0 / (tau * SR))
    w = 2 * np.pi * freq / SR
    b = [(1 - r) * np.sqrt(1 - 2 * r * np.cos(2 * w) + r * r)]
    a = [1, -2 * r * np.cos(w), r * r]
    return signal.lfilter(b, a, x)


def wood_hit(modes, contact_ms=2.0, contact_lp=3000, contact_mix=0.15, length=0.25, attack_ms=3.0):
    """One strike. modes: (freq, tau, gain) for each resonance of the body.
    attack_ms fades the onset in, so the hit lands like a soft mallet."""
    n = int(length * SR)
    burst = np.zeros(n)
    m = max(8, int(contact_ms / 1000 * SR))
    burst[:m] = rng.standard_normal(m) * np.hanning(m)
    burst = signal.sosfilt(signal.butter(4, contact_lp, 'low', fs=SR, output='sos'), burst)
    body = sum(g * wood_resonator(burst, f * rng.uniform(0.99, 1.01), t) for f, t, g in modes)
    x = body + contact_mix * burst
    a = int(attack_ms / 1000 * SR)
    x[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    return x


def wood_finish(x, rms_db, hp=220, lp=6000):
    x = signal.sosfilt(signal.butter(2, hp, 'high', fs=SR, output='sos'), x)
    x = signal.sosfilt(signal.butter(2, lp, 'low', fs=SR, output='sos'), x)
    tail = int(0.03 * SR)
    x[-tail:] *= np.linspace(1, 0, tail) ** 2
    # trim trailing near-silence
    keep = np.nonzero(np.abs(x) > np.abs(x).max() * 0.002)[0][-1] + int(0.01 * SR)
    x = x[:keep]
    # level by loudness of the audible part, never past -3 dBFS peak
    loud = x[np.abs(x) > np.abs(x).max() * 0.05]
    x = x / np.sqrt((loud ** 2).mean()) * 10 ** (rms_db / 20)
    return x * min(1, 10 ** (-3 / 20) / np.abs(x).max())


# Small hardwood tap: the "done" latch, click then a softer lower clock.
def wood_done():
    click = wood_hit([(1000, 0.010, 1.0), (2500, 0.004, 0.2)], contact_ms=4.0, contact_lp=1800, contact_mix=0.03, attack_ms=2.5)
    clock = wood_hit([(700, 0.018, 1.0), (1700, 0.006, 0.2)], contact_ms=6.0, contact_lp=1400, contact_mix=0.03, attack_ms=3.5)
    return wood_finish(place([(0, click, 0.45), (0.06, clock, 1.0)], 0.3), -30, lp=2800)


# Knuckle knock-knock on a desk: muffled mid body, no ring.
def wood_input():
    def knock():
        return wood_hit([(400, 0.018, 1.0), (920, 0.008, 0.3)],
                   contact_ms=9.0, contact_lp=900, contact_mix=0.05, attack_ms=4.5)
    return wood_finish(place([(0, knock(), 1.0), (0.14, knock(), 0.8)], 0.35), -28, hp=240, lp=2200)


# Pencil tick on paper: tiny and light.
def wood_agent():
    tick = wood_hit([(1500, 0.005, 1.0), (3200, 0.002, 0.25)], contact_ms=2.5, contact_lp=2800, contact_mix=0.05,
               length=0.08, attack_ms=1.8)
    return wood_finish(tick, -34, hp=400, lp=3500)


# Dull thud, like a closed book set down on felt.
def wood_failed():
    thud = wood_hit([(290, 0.026, 1.0), (620, 0.010, 0.35)],
               contact_ms=12.0, contact_lp=600, contact_mix=0.05, length=0.3, attack_ms=6.0)
    return wood_finish(thud, -27, hp=200, lp=1600)


# Each set: folder under sounds/ ('' for the default) and its four sounds.
SETS = {
    '': {'done': done, 'input': input_, 'agent': agent, 'failed': failed},
    'wood': {'done': wood_done, 'input': wood_input, 'agent': wood_agent, 'failed': wood_failed},
}


def write(path, x):
    pcm = np.clip(np.round(x * 32767), -32768, 32767).astype('<i2')
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def main():
    global rng
    made = {}
    for folder, sounds in SETS.items():
        rng = np.random.default_rng(7)
        out = OUT / folder
        out.mkdir(exist_ok=True)
        for name, make in sounds.items():
            x = make()
            if not folder:
                made[name] = x
            write(out / f'{name}.wav', x)
            for level in LEVELS:
                write(out / f'{name}-{level}.wav', x * level / 100)
    if '--preview' in sys.argv:
        gap = np.zeros(int(0.7 * SR))
        write(sys.argv[sys.argv.index('--preview') + 1], np.concatenate([p for x in made.values() for p in (x, gap)]))


if __name__ == '__main__':
    main()
