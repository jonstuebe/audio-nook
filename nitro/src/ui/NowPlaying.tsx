// Now Playing (player.contract): the cover, title and chapter, a scrubber marked at each chapter,
// previous/next chapter and ±30 s around Play, volume, speed and the chapter list; and the small
// card the sidebar shows while a book is loaded.
import { useRef, useState } from 'react'
import { DesktopMenu, Slider } from 'nitro-ui-desktop'
import { Text, View, type ViewRef } from 'nitro-ui-renderer'
import { Cover, Icon } from './Cover'
import { clock, percentText } from './format'
import { useTap } from './hooks'
import { Page } from './Library'
import type { Nav } from './Main'
import { openMiniPlayer } from './MiniPlayer'
import { chapterIndex, usePlayer, type PlayerApi } from './player'
import { useTheme, type Theme } from './theme'

export const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3]
export const rateText = (r: number) => `${r}×`

export function IconButton({ name, size = 20, color, label, onPress, box = 36, background }: {
  name: string; size?: number; color: string; label: string; onPress: () => void; box?: number; background?: string
}) {
  const tap = useTap(onPress)
  return (
    <View gestureRecognizers={tap}
      layout={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }}
      style={{ cornerRadius: box / 2, background: background ?? 'transparent' }}>
      <Icon name={name} size={size} color={color} />
    </View>
  )
}

/** The scrubber: the book's length with a tick at each chapter start; dragging seeks on release. */
export function Scrubber({ t, p, width }: { t: Theme; p: PlayerApi; width?: number }) {
  const s = p.session
  const [dragging, setDragging] = useState<number | null>(null)
  if (!s) return null
  const duration = s.duration || 1
  const shown = dragging ?? p.position
  return (
    <View layout={{ gap: 4, width }}>
      <View>
        <Slider
          value={shown}
          min={0}
          max={duration}
          continuous
          accessibilityLabel="Position"
          onValueChange={(v) => {
            setDragging(v)
            p.seek(v)
            setDragging(null)
          }}
        />
      </View>
      <View layout={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text fontSize={11} color={t.secondary}>{clock(shown)}</Text>
        <Text fontSize={11} color={t.secondary}>{p.buffering ? 'Loading…' : percentText(shown / duration)}</Text>
        <Text fontSize={11} color={t.secondary}>-{clock(duration - shown)}</Text>
      </View>
    </View>
  )
}

export function Transport({ t, p, big = true }: { t: Theme; p: PlayerApi; big?: boolean }) {
  const k = big ? 1 : 0.7
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <IconButton name="backward.end.fill" size={18 * k} color={t.label} label="Previous Chapter" onPress={() => p.chapter(-1)} />
      <IconButton name="gobackward.30" size={26 * k} color={t.label} label="Skip Back 30 Seconds" onPress={() => p.skip(-30)} box={44 * k} />
      <IconButton name={p.playing ? 'pause.fill' : 'play.fill'} size={28 * k} color={t.dark ? '#000000' : '#ffffff'} background={t.label} label={p.playing ? 'Pause' : 'Play'} onPress={p.toggle} box={72 * k} />
      <IconButton name="goforward.30" size={26 * k} color={t.label} label="Skip Forward 30 Seconds" onPress={() => p.skip(30)} box={44 * k} />
      <IconButton name="forward.end.fill" size={18 * k} color={t.label} label="Next Chapter" onPress={() => p.chapter(1)} />
    </View>
  )
}

function SpeedButton({ t, p }: { t: Theme; p: PlayerApi }) {
  const ref = useRef<ViewRef | null>(null)
  const tap = useTap(() => {
    if (!ref.current) return
    DesktopMenu.showContextMenu(RATES.map((r) => ({ id: `rate-${r}`, label: rateText(r), checked: r === p.rate, onClick: () => p.setRate(r) })), { x: 0, y: 28, view: ref.current })
  })
  return (
    <View ref={ref} gestureRecognizers={tap} layout={{ paddingHorizontal: 14, paddingVertical: 4 }} style={{ background: t.fillStrong, cornerRadius: 12 }}>
      <Text fontSize={12} fontWeight="semibold" color={t.label}>{rateText(p.rate)}</Text>
    </View>
  )
}

export function NowPlaying({ nav }: { nav: Nav }) {
  const t = useTheme()
  const p = usePlayer()
  const [chapters, setChapters] = useState(false)
  const s = p.session
  if (!s) return <Page><Text fontSize={14} color={t.secondary}>Nothing is playing.</Text></Page>
  const ci = chapterIndex(s, p.position)
  const ch = s.chapters[ci]

  return (
    <Page>
      <View layout={{ flexDirection: 'row', justifyContent: 'center', gap: 40 }}>
        <View layout={{ width: 340, gap: 14, paddingTop: 20 }}>
          <Cover src={s.cover} size={340} radius={12} title={s.title} />
          <View layout={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
            <View layout={{ flex: 1, gap: 2 }}>
              <Text fontSize={17} fontWeight="bold" color={t.label} numberOfLines={1}>{s.title}</Text>
              <Text fontSize={15} color={t.secondary} numberOfLines={1}>{s.author}</Text>
              <Text fontSize={11} color={t.secondary} numberOfLines={1}>{ch?.title ?? ''}</Text>
            </View>
            <IconButton name="ellipsis" size={14} color={t.label} label="More" background={t.fill}
              onPress={() => nav.push({ kind: 'item', id: s.itemId })} />
          </View>
          <Scrubber t={t} p={p} />
          {p.error ? <Text fontSize={12} color={t.red}>{p.error}</Text> : null}
          <Transport t={t} p={p} />
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="speaker.fill" size={12} color={t.secondary} />
            <View layout={{ flex: 1 }}>
              <Slider value={p.volume} min={0} max={1} continuous accessibilityLabel="Volume" onValueChange={p.setVolume} />
            </View>
            <Icon name="speaker.wave.3.fill" size={14} color={t.secondary} />
          </View>
          <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <SpeedButton t={t} p={p} />
            <IconButton name="list.bullet" size={16} color={chapters ? t.accent : t.label} label="Chapters" onPress={() => setChapters((c) => !c)} />
            <IconButton name="pip.enter" size={16} color={t.label} label="Mini Player" onPress={openMiniPlayer} />
          </View>
        </View>
        {chapters ? (
          <View layout={{ width: 300, paddingTop: 20, gap: 4 }}>
            <Text fontSize={17} fontWeight="bold" color={t.label}>Chapters</Text>
            {s.chapters.map((c, i) => (
              <ChapterLine key={c.id} t={t} title={c.title} at={clock(c.start)} current={i === ci} onPress={() => p.seek(c.start)} />
            ))}
          </View>
        ) : null}
      </View>
    </Page>
  )
}

function ChapterLine({ t, title, at, current, onPress }: { t: Theme; title: string; at: string; current: boolean; onPress: () => void }) {
  const tap = useTap(onPress)
  return (
    <View gestureRecognizers={tap} layout={{ flexDirection: 'row', paddingVertical: 6, paddingHorizontal: 8, gap: 8 }} style={{ background: current ? t.fill : 'transparent', cornerRadius: 6 }}>
      <Text fontSize={13} color={t.label} fontWeight={current ? 'semibold' : 'regular'} layout={{ flex: 1 }} numberOfLines={1}>{title}</Text>
      <Text fontSize={12} color={t.secondary}>{at}</Text>
    </View>
  )
}

/** The sidebar's card while a book is loaded: cover, title, Play/Pause and progress. */
export function SidebarNowPlaying({ onOpen }: { onOpen: () => void }) {
  const t = useTheme()
  const p = usePlayer()
  const open = useTap(onOpen)
  const s = p.session
  if (!s) return null
  const progress = s.duration ? p.position / s.duration : 0
  return (
    <View gestureRecognizers={open} layout={{ padding: 8, gap: 8 }} style={{ background: t.fillStrong, cornerRadius: 10 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Cover src={s.cover} size={36} radius={4} shadow={false} />
        <View layout={{ flex: 1 }}>
          <Text fontSize={12} fontWeight="semibold" color={t.label} numberOfLines={1}>{s.title}</Text>
          <Text fontSize={11} color={t.secondary} numberOfLines={1}>{s.author}</Text>
        </View>
        <IconButton name={p.playing ? 'pause.fill' : 'play.fill'} size={14} color={t.label} label={p.playing ? 'Pause' : 'Play'} onPress={p.toggle} box={28} />
      </View>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View layout={{ flex: 1, height: 3 }} style={{ background: t.track, cornerRadius: 2 }}>
          <View layout={{ width: `${Math.round(Math.min(1, progress) * 100)}%`, height: 3 }} style={{ background: t.secondary, cornerRadius: 2 }} />
        </View>
        <Text fontSize={10} color={t.secondary}>{percentText(progress)}</Text>
      </View>
    </View>
  )
}
