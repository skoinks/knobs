import type { ThemeColors } from 'claude-code'

import type { Accent, Palette } from '../types'
import { oklch } from './color'
import { makeColors } from './make-colors'

type Definition = Parameters<typeof makeColors>[0]

// Subdued themes: surfaces step about 0.04 in OKLCH lightness so cards and panels separate,
// with near-gray chroma. Accent stops 300 (dark) and 600 (light) are set apart so links read as links.
// Generated from lightness steps and checked with makeColors.
export const PALETTES: Record<Exclude<Palette, 'app'>, Definition> = {
  graphite: {
    label: 'Graphite',
    roles: {
      accent: { seed: '#677689', stops: { 300: '#b9cce5', 600: '#39495d' } },
      danger: '#a35a52',
      success: '#5b7f66',
      warning: '#977d48',
      pro: '#776b92',
    },
    light: {
      gray: {
        anchors: {
          'surface-0': '#dee0e2',
          'surface-1': '#eaebed',
          'surface-2': '#f5f7f9',
          'text-primary': '#1d1e20',
          'text-secondary': '#4a4c4e',
          'text-muted': '#66686a',
        },
      },
    },
    dark: {
      gray: {
        anchors: {
          'surface-0': '#121314',
          'surface-1': '#1b1c1e',
          'surface-2': '#262728',
          'surface-3': '#262729',
          'text-primary': '#eef0f3',
          'text-secondary': '#b9bbbd',
          'text-muted': '#929496',
        },
      },
    },
  },
  slate: {
    label: 'Slate',
    roles: {
      accent: { seed: '#5c7794', stops: { 300: '#accef3', 600: '#2c4a69' } },
      danger: '#a35a52',
      success: '#5b7f66',
      warning: '#977d48',
      pro: '#776b92',
    },
    light: {
      gray: {
        anchors: {
          'surface-0': '#d6dce3',
          'surface-1': '#e2e8ee',
          'surface-2': '#edf4fa',
          'text-primary': '#1a1f24',
          'text-secondary': '#474c52',
          'text-muted': '#62686e',
        },
      },
    },
    dark: {
      gray: {
        anchors: {
          'surface-0': '#0c1015',
          'surface-1': '#161a1f',
          'surface-2': '#202529',
          'surface-3': '#20252a',
          'text-primary': '#eaf1f8',
          'text-secondary': '#b5bbc2',
          'text-muted': '#8e949b',
        },
      },
    },
  },
  paper: {
    label: 'Paper',
    roles: {
      accent: { seed: '#827163', stops: { 300: '#dcc6b4', 600: '#554435' } },
      danger: '#a35a52',
      success: '#5b7f66',
      warning: '#977d48',
      pro: '#776b92',
    },
    light: {
      gray: {
        anchors: {
          'surface-0': '#e3dfdc',
          'surface-1': '#eeeae7',
          'surface-2': '#faf6f3',
          'text-primary': '#1f1e1d',
          'text-secondary': '#4d4b4a',
          'text-muted': '#696766',
        },
      },
    },
    dark: {
      gray: {
        anchors: {
          'surface-0': '#151210',
          'surface-1': '#1f1c1a',
          'surface-2': '#292624',
          'surface-3': '#292724',
          'text-primary': '#f2f0ee',
          'text-secondary': '#bcbab8',
          'text-muted': '#959392',
        },
      },
    },
  },
  sage: {
    label: 'Sage',
    roles: {
      accent: { seed: '#677a6d', stops: { 300: '#bad2c1', 600: '#394d40' } },
      danger: '#a35a52',
      success: '#5b7f66',
      warning: '#977d48',
      pro: '#776b92',
    },
    light: {
      gray: {
        anchors: {
          'surface-0': '#d9ddda',
          'surface-1': '#e4e8e5',
          'surface-2': '#f0f4f1',
          'text-primary': '#1d1e1d',
          'text-secondary': '#4b4c4b',
          'text-muted': '#666867',
        },
      },
    },
    dark: {
      gray: {
        anchors: {
          'surface-0': '#0e110f',
          'surface-1': '#181a19',
          'surface-2': '#222523',
          'surface-3': '#222523',
          'text-primary': '#eff1ef',
          'text-secondary': '#b9bbba',
          'text-muted': '#929493',
        },
      },
    },
  },
  mauve: {
    label: 'Mauve',
    roles: {
      accent: { seed: '#7c6f83', stops: { 300: '#d5c3dd', 600: '#504157' } },
      danger: '#a35a52',
      success: '#5b7f66',
      warning: '#977d48',
      pro: '#776b92',
    },
    light: {
      gray: {
        anchors: {
          'surface-0': '#dddadf',
          'surface-1': '#e9e6ea',
          'surface-2': '#f4f1f6',
          'text-primary': '#1f1d20',
          'text-secondary': '#4d4b4e',
          'text-muted': '#686769',
        },
      },
    },
    dark: {
      gray: {
        anchors: {
          'surface-0': '#110f12',
          'surface-1': '#1b191c',
          'surface-2': '#252326',
          'surface-3': '#252326',
          'text-primary': '#f1eff2',
          'text-secondary': '#bcb9bd',
          'text-muted': '#959396',
        },
      },
    },
  },
  ink: {
    label: 'Ink',
    roles: {
      accent: { seed: '#63768f', stops: { 300: '#b4cdec', 600: '#344963' } },
      danger: '#a35a52',
      success: '#5b7f66',
      warning: '#977d48',
      pro: '#776b92',
    },
    light: {
      gray: {
        anchors: {
          'surface-0': '#e1e3e5',
          'surface-1': '#eef0f3',
          'surface-2': '#fafcfe',
          'text-primary': '#0e1012',
          'text-secondary': '#3b3d40',
          'text-muted': '#595b5e',
        },
      },
    },
    dark: {
      gray: {
        anchors: {
          'surface-0': '#0c0d0f',
          'surface-1': '#17181a',
          'surface-2': '#232426',
          'surface-3': '#26282a',
          'text-primary': '#f1f4f7',
          'text-secondary': '#c2c4c7',
          'text-muted': '#9c9fa1',
        },
      },
    },
  },
}

const made = new Map<string, ThemeColors>()

const ACCENT_HUES: Record<Exclude<Accent, 'app'>, number> = {
  blue: 250,
  teal: 195,
  green: 150,
  amber: 80,
  orange: 55,
  red: 25,
  pink: 350,
  purple: 305,
  gray: 0,
}

/** An accent as makeColors takes it: a muted seed, links light in dark mode and dark in light mode. */
export function accentRole(accent: Exclude<Accent, 'app'>) {
  const h = ACCENT_HUES[accent]
  const c = accent === 'gray' ? 0 : 1
  return { seed: oklch(0.56, 0.05 * c, h), stops: { 300: oklch(0.84, 0.06 * c, h), 600: oklch(0.4, 0.06 * c, h) } }
}

/** The theme's colors for a primary palette and an accent, built once per pick. */
export function paletteColors(palette: Palette, accent: Accent, contrast: 'normal' | 'more'): ThemeColors | undefined {
  if (palette === 'app' && accent === 'app') return undefined
  const key = `${palette}-${accent}-${contrast}`
  let colors = made.get(key)
  if (!colors) {
    const base: Definition = palette === 'app' ? { label: 'Accent' } : PALETTES[palette]
    const roles = accent === 'app' ? base.roles : { ...base.roles, accent: accentRole(accent) }
    colors = makeColors({ ...base, roles, ...(contrast === 'more' ? { contrast: 'more' as const } : {}) }).theme
    made.set(key, colors)
  }
  return colors
}
