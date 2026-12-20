# Sounds

The subtle set, the default, is synthesized by `scripts/make-sounds.mjs`: a few milliseconds of filtered noise with a damped body, unpitched, so they read as tactile feedback rather than notes. Running it again makes every file anew: same recipe, fresh noise, so the taps come out slightly different from the shipped ones.

| File | Sound | Plays when |
|---|---|---|
| `done.wav` | one soft fingertip tap | Claude finishes a turn |
| `input.wav` | two light taps | Claude needs your input |
| `agent.wav` | faint fingernail tick | A subagent finishes |
| `failed.wav` | muffled thump, a palm on a cushion | A turn or subagent fails |

The louder set, picked under Alerts > Sound set, sits in `wood/`: small tuned wooden sounds (a latch click-clock, a knuckle knock-knock, a pencil tick, a thud on felt).

Each also ships mixed down to 10, 25, 50 and 75% (`done-25.wav` and so on), since Windows' WAV player has no volume control.
