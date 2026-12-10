import { Image, Text, View } from 'nitro-ui-renderer'
import { ImageFactory, ImageLoader } from 'nitro-ui-renderer/hybrids'
import { useTheme } from './theme'

// One loader per image address, shared by every view that shows it. ABS serves covers and author
// photos without auth; a downloaded book's cover is a file on disk.
const loaders = new Map<string, ImageLoader>()
export function imageFor(src: string): ImageLoader | undefined {
  if (!src) return undefined
  let loader = loaders.get(src)
  if (!loader) {
    loader = src.startsWith('/')
      ? new ImageLoader(() => ImageFactory.loadFromFileAsync(src))
      : new ImageLoader(async () => {
          const res = await fetch(src)
          if (!res.ok) throw new Error(`Image request failed: ${res.status}`)
          return res.arrayBuffer()
        })
    loaders.set(src, loader)
  }
  return loader
}

/** A square cover with rounded corners and a soft shadow, as library.contract draws it. */
export function Cover({ src, size, radius = 6, shadow = true, title = '' }: { src: string; size: number; radius?: number; shadow?: boolean; title?: string }) {
  const t = useTheme()
  return (
    <View
      layout={{ width: size, height: size, flexShrink: 0 }}
      style={{ cornerRadius: radius, background: t.fill, boxShadow: shadow ? [{ offsetX: 0, offsetY: 4, blurRadius: 12, color: t.shadow }] : undefined }}
    >
      {src ? (
        <Image image={imageFor(src)} resizeMode="cover" layout={{ width: size, height: size }} style={{ cornerRadius: radius }} />
      ) : (
        <View layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 8 }}>
          <Text fontSize={12} color={t.secondary} numberOfLines={3} textAlign="center">{title}</Text>
        </View>
      )}
    </View>
  )
}

/** An SF Symbol as an image. */
const symbols = new Map<string, ImageLoader>()
export function symbol(name: string): ImageLoader {
  let s = symbols.get(name)
  if (!s) {
    s = new ImageLoader(async () => ImageFactory.loadFromSymbol(name))
    symbols.set(name, s)
  }
  return s
}
export function Icon({ name, size = 16, color }: { name: string; size?: number; color: string }) {
  return <Image image={symbol(name)} resizeMode="contain" layout={{ width: size, height: size }} style={{ tintColor: color }} />
}
