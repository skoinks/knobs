import type { EngineInterface } from 'claude-code'

export const PANE = 'knobs'
export const TITLE = 'Knobs'

/** Opens the /knobs settings pane. */
export async function openKnobs($: EngineInterface): Promise<void> {
  await $.ui.open({ id: PANE, title: TITLE, focus: true })
}
