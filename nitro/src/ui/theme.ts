import { useColorScheme } from 'nitro-ui-renderer'

export type Theme = ReturnType<typeof themeFor>

// macOS's semantic colours as plain values (NitroUI has no dynamic system colours).
export function themeFor(dark: boolean) {
  return {
    dark,
    canvas: dark ? '#1e1e1e' : '#ffffff',
    label: dark ? '#ffffffe6' : '#000000e0',
    secondary: dark ? '#ebebf599' : '#3c3c4399',
    tertiary: dark ? '#ebebf54d' : '#3c3c434d',
    accent: dark ? '#0a84ff' : '#007aff',
    red: dark ? '#ff453a' : '#ff3b30',
    fill: dark ? '#ffffff14' : '#0000000d',
    fillStrong: dark ? '#ffffff26' : '#0000001a',
    separator: dark ? '#ffffff1a' : '#0000001a',
    sidebar: dark ? '#262626' : '#f5f5f5',
    card: dark ? '#2a2a2a' : '#f5f5f7',
    track: dark ? '#ffffff33' : '#00000026',
    shadow: dark ? '#00000099' : '#00000040',
  }
}

export function useTheme(): Theme {
  return themeFor(useColorScheme() === 'dark')
}
