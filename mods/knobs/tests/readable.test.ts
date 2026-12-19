import { expect, test } from 'claude-code/testing'

import { DEFAULTS, buildStyle, buildTheme, hidesCall, hidesGroup, toolColor, withDefaults } from '../hooks/readable'

const PLAIN = withDefaults({ readability: { spacing: 'app', mine: 'app', replies: 'app' } })

test('defaults box both kinds of message and leave the rest to the app', async () => {
  const style = buildStyle(DEFAULTS.readability)
  expect(style?.UserMessage).toBeDefined()
  expect(style?.AssistantMessage).toBeDefined()
  expect(style?.Text?.fontWeight).toBeUndefined()
  expect(style?.ToolUse).toBeUndefined()
})

test('every choice at the default leaves the theme alone', async () => {
  expect(buildStyle(PLAIN.readability)).toBeUndefined()
  expect(buildTheme(PLAIN)).toBeUndefined()
  expect(buildTheme({ ...PLAIN, colors: { palette: 'mauve', accent: 'app', contrast: 'more' } })?.colors).toBeDefined()
})

test('line height follows the picked size and stays in range', async () => {
  expect(buildStyle({ ...PLAIN.readability, size: '16', spacing: 'roomy' })?.Text?.lineHeight).toBe(28)
  expect(buildStyle({ ...PLAIN.readability, size: '12', spacing: 'tight' })?.Text?.lineHeight).toBe(15)
  expect(buildStyle({ ...PLAIN.readability, size: '22', spacing: 'airy' })?.Text?.lineHeight).toBe(44)
})

test('only my messages can be restyled', async () => {
  const style = buildStyle({ ...PLAIN.readability, mine: 'outline' })
  expect(style?.UserMessage).toBeDefined()
  expect(style?.AssistantMessage).toBeUndefined()
})

test('tool row color and font are separate', async () => {
  expect(buildStyle({ ...PLAIN.readability, toolFont: 'code' })?.ToolUse).toEqual({ fontFamily: ['code'] })
  expect(buildStyle({ ...PLAIN.readability, toolBrightness: 'brighter' })?.ToolUse).toEqual({ color: 'text-primary' })
})

test('weight, font and letter spacing reach the style', async () => {
  const style = buildStyle({ ...PLAIN.readability, weight: 'medium', font: 'serif', letters: 'tighter' })
  expect(style?.Text).toEqual({ fontWeight: 'medium', fontFamily: ['serif'], letterSpacing: -0.3 })
})

test('stored junk falls back to the defaults', async () => {
  expect(withDefaults(undefined)).toEqual(DEFAULTS)
  const s = withDefaults({ graph: { on: false }, readability: { size: '99', mine: 'plain' }, alerts: { volume: '200' } })
  expect(s.graph.on).toBe(false)
  expect(s.readability).toEqual({ ...DEFAULTS.readability, mine: 'plain' })
  expect(s.alerts.volume).toBe(DEFAULTS.alerts.volume)
})

test('every theme builds without throwing', async () => {
  for (const palette of ['graphite', 'slate', 'paper', 'sage', 'mauve', 'ink'] as const) {
    expect(buildTheme({ ...PLAIN, colors: { palette, accent: 'app', contrast: 'more' } })?.colors).toBeDefined()
  }
})

test('tool rows: Failed only keeps failures, Off hides all, the full transcript shows all', async () => {
  const done = { isRunning: false, isErrored: false, isInterrupted: false }
  expect(hidesCall('app', done)).toBe(false)
  expect(hidesCall('hide', done)).toBe(true)
  expect(hidesCall('hide', { ...done, isRunning: true })).toBe(true)
  expect(hidesCall('hide', { ...done, isErrored: true })).toBe(false)
  expect(hidesCall('hide', { ...done, isInterrupted: true })).toBe(false)
  expect(hidesCall('off', { ...done, isErrored: true })).toBe(true)
  expect(hidesCall('off', { ...done, isExpanded: true })).toBe(false)
  expect(hidesGroup('hide', { isActive: false, isExpanded: false, isCallsOnly: true })).toBe(true)
  expect(hidesGroup('hide', { isActive: false, isExpanded: false, isCallsOnly: false })).toBe(false)
  expect(hidesGroup('off', { isActive: true, isExpanded: false, isCallsOnly: false })).toBe(true)
})

test('tool color and brightness combine', async () => {
  expect(toolColor({ toolColor: 'app', toolBrightness: 'app' })).toBeUndefined()
  expect(toolColor({ toolColor: 'app', toolBrightness: 'dimmer' })).toBe('text-secondary')
  const dark = toolColor({ toolColor: 'green', toolBrightness: 'dimmer' })
  const light = toolColor({ toolColor: 'green', toolBrightness: 'brighter' })
  expect(dark).toMatch(/^#[0-9a-f]{6}$/)
  expect(dark).not.toBe(light)
  expect(toolColor({ toolColor: 'accent', toolBrightness: 'brightest' })).toBe('text-accent')
})

test('an accent alone, or with a primary theme, gives colors', async () => {
  expect(buildTheme({ ...PLAIN, colors: { palette: 'app', accent: 'teal', contrast: 'normal' } })?.colors).toBeDefined()
  expect(buildTheme({ ...PLAIN, colors: { palette: 'slate', accent: 'amber', contrast: 'normal' } })?.colors).toBeDefined()
})
