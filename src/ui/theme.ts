import { useEffect, useState } from 'react'
import { useColorScheme } from 'nitro-ui-renderer'
import { NookSystem, type NookColors } from 'app-nookkit'

export type Theme = ReturnType<typeof themeFor>

// macOS's semantic colours (labelColor, controlAccentColor, windowBackgroundColor…), resolved by
// NookKit for the current appearance, so the app follows light/dark, the accent colour and
// Increase Contrast. NitroUI takes plain colour values, so they are re-read when the system's
// colours change.
const cache = new Map<string, NookColors>()
let epoch = 0
const listeners = new Set<() => void>()
let watching = false

function colors(dark: boolean): NookColors {
  const key = `${dark}:${epoch}`
  let c = cache.get(key)
  if (!c) {
    c = NookSystem.colors(dark)
    cache.set(key, c)
  }
  return c
}

export function themeFor(dark: boolean) {
  const c = colors(dark)
  return {
    dark,
    canvas: c.windowBackground,
    content: c.controlBackground,
    label: c.label,
    secondary: c.secondaryLabel,
    tertiary: c.tertiaryLabel,
    accent: c.accent,
    red: c.red,
    fill: c.fill,
    fillStrong: c.secondaryFill,
    separator: c.separator,
    selection: c.unemphasizedSelectedContentBackground,
    // NSShadow's usual cover shadow: shadowColor (black) at a quarter, deeper in dark mode.
    shadow: dark ? '#00000099' : '#00000040',
  }
}

export function useTheme(): Theme {
  const dark = useColorScheme() === 'dark'
  const [, setTick] = useState(0)
  useEffect(() => {
    const bump = () => setTick((n) => n + 1)
    listeners.add(bump)
    if (!watching) {
      watching = true
      NookSystem.setOnColorsChange(() => {
        epoch++
        cache.clear()
        listeners.forEach((l) => l())
      })
    }
    return () => { listeners.delete(bump) }
  }, [])
  return themeFor(dark)
}
