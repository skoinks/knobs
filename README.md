# Knobs

The knobs Claude didn't come with.

Quality-of-life settings for the Claude desktop app, in one mod opened with `/knobs`.

- **Theme:** subdued primary palettes and accent colors.
- **Readability:** text size, line and letter spacing, font, weight, message boxes, tool rows, folded code blocks.
- **Timestamps** and **token counts** on messages.
- **Subagent graph:** the session's subagents as a live branch graph above the message box.
- **Alerts:** a soft sound when Claude finishes, fails, or needs your input, for when system notifications are muted. A subtle set and a more noticeable one.
- **Usage:** your weekly limit against an even pace and your past weeks, with reminders. Right-click > Usage graph shows it above the message box.
- **Find** (`/knobs-find`, or right-click > Find in session) and **export** (`/knobs-export`) for the session.

## Screenshots

The `/knobs` settings:

<img src="docs/screenshots/0-settings.png" alt="The Knobs settings pane" width="380">

The same conversation with different settings:

| Claude's default | Graphite, larger text, boxes, timestamps and tokens |
| --- | --- |
| ![Default look](docs/screenshots/1-default.png) | ![Graphite theme](docs/screenshots/2-graphite.png) |
| **Paper, serif, outlined boxes** | **Ink, high contrast, monospace** |
| ![Paper theme](docs/screenshots/3-paper.png) | ![Ink theme](docs/screenshots/4-ink.png) |

Subagents as branches above the message box:

![Subagent graph](docs/screenshots/5-subagent-graph.png)

Find in the session:

![Find bar](docs/screenshots/6-find.png)

The usage graph (right-click > Usage graph), with the 5-hour window beside the weekly one on plans that have it:

![Usage graph](docs/screenshots/7-usage-graph.png)

## Install

Needs Claude Code 2.1.347 or newer, with mods. Built for the Claude desktop app on Windows; other platforms are untested.

The easy way: paste `https://github.com/skoinks/knobs` into Claude and ask it to install it.

Or run:

```
claude plugin marketplace add skoinks/knobs
claude plugin install knobs@knobs
```

Then run `/reload-plugins` (or start a new session) and open `/knobs`.

## Limitations

- **Tested on the Windows desktop app only.** On macOS and Linux, sounds go through Claude Code's own audio player, which is untested. The terminal and VS Code draw some features differently.
- **Timestamps, token counts and file changes read Claude Code's transcript files.** That format is internal and can change with any update, so these may stop working until Knobs catches up.
- **Your own messages' time is part of their text** in the desktop app, in small subscript digits. The app draws only the text of your messages, so that time can't take the timestamp font and color settings.
- **File changes counts Claude's edit and write tools** only. Files changed through shell commands are not counted.
- **Find jumps only to messages the app has loaded.** For an older match, scroll up first, then press Next again.

## Developing

To load the mod from a working copy and reload it in every session when a file is saved, add this to the `env` block of `~/.claude/settings.json` (paths separated by `;` on Windows, `:` elsewhere), and uninstall the installed copy:

```json
"CLAUDE_CODE_PLUGIN_DIRS": "<path to this repo>/mods/knobs",
"CLAUDE_CODE_PLUGIN_DIR_WATCH": "1"
```

Check and test:

```
claude plugin validate mods/knobs
claude plugin test mods/knobs
```

`node scripts/make-sounds.mjs` rebuilds the alert sounds in `mods/knobs/sounds/`. It needs only Node.

## License

Apache 2.0, see [LICENSE](LICENSE). If you share Knobs or something built from it, keep the [NOTICE](NOTICE) file with it.
