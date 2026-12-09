// Now Playing (player.contract): the cover, title and chapter, the position slider (NSSlider),
// previous/next chapter and ±30 s around Play as NSButtons with SF Symbols, volume (NSSlider),
// speed (NSPopUpButton) and the chapters as a table; and the small card the sidebar shows while a
// book is loaded.
import { useState } from 'react'
import { Button, PopUpButton, ProgressIndicator, Slider, type ControlSize } from 'nitro-ui-desktop'
import { Text, View } from 'nitro-ui-renderer'
import { Table } from 'app-nookkit'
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

/** An SF Symbol button with no bezel, as media controls are drawn in macOS. */
export function SymbolButton({ name, label, onPress, size = 'large' }: { name: string; label: string; onPress: () => void; size?: ControlSize }) {
  return <Button symbolName={name} variant="borderless" size={size} accessibilityLabel={label} tooltip={label} onPress={onPress} />
}

/** The position slider and the times either side of it. */
export function Scrubber({ t, p, width }: { t: Theme; p: PlayerApi; width?: number }) {
  const s = p.session
  if (!s) return null
  const duration = s.duration || 1
  return (
    <View layout={{ gap: 2, width }}>
      <Slider value={p.position} min={0} max={duration} continuous={false} accessibilityLabel="Position" onValueChange={p.seek} />
      <View layout={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text fontSize={11} color={t.secondary}>{clock(p.position)}</Text>
        <Text fontSize={11} color={t.secondary}>{p.buffering ? 'Loading…' : percentText(p.position / duration)}</Text>
        <Text fontSize={11} color={t.secondary}>-{clock(duration - p.position)}</Text>
      </View>
    </View>
  )
}

export function Transport({ p, big = true }: { p: PlayerApi; big?: boolean }) {
  const size: ControlSize = big ? 'large' : 'regular'
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <SymbolButton name="backward.end.fill" label="Previous Chapter" size={size} onPress={() => p.chapter(-1)} />
      <SymbolButton name="gobackward.30" label="Skip Back 30 Seconds" size={size} onPress={() => p.skip(-30)} />
      <SymbolButton name={p.playing ? 'pause.fill' : 'play.fill'} label={p.playing ? 'Pause' : 'Play'} size={size} onPress={p.toggle} />
      <SymbolButton name="goforward.30" label="Skip Forward 30 Seconds" size={size} onPress={() => p.skip(30)} />
      <SymbolButton name="forward.end.fill" label="Next Chapter" size={size} onPress={() => p.chapter(1)} />
    </View>
  )
}

export function SpeedPopUp({ p, size = 'regular' }: { p: PlayerApi; size?: ControlSize }) {
  return (
    <PopUpButton
      options={RATES.map((r) => ({ id: String(r), label: rateText(r) }))}
      selectedId={String(p.rate)}
      size={size}
      tooltip="Playback Speed"
      accessibilityLabel="Playback Speed"
      onSelect={(id) => p.setRate(Number(id))}
    />
  )
}

const CHAPTER_COLUMNS = [
  { id: 'title', title: 'Chapter', width: 220, grows: true },
  { id: 'start', title: 'Starts', width: 70, align: 'right', numeric: true, secondary: true },
]

export function NowPlaying({ nav }: { nav: Nav }) {
  const t = useTheme()
  const p = usePlayer()
  const [chapters, setChapters] = useState(true)
  const s = p.session
  if (!s) return <Page><Text fontSize={13} color={t.secondary}>Nothing is playing.</Text></Page>
  const ci = chapterIndex(s, p.position)
  const ch = s.chapters[ci]

  return (
    <View layout={{ flex: 1, flexDirection: 'row' }} style={{ background: t.content }}>
      <View layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <View layout={{ width: 320, gap: 12 }}>
          <Cover src={s.cover} size={320} radius={10} title={s.title} />
          <View layout={{ flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 8 }}>
            <View layout={{ flex: 1, gap: 2 }}>
              <Text fontSize={15} fontWeight="bold" color={t.label} numberOfLines={1}>{s.title}</Text>
              <Text fontSize={13} color={t.secondary} numberOfLines={1}>{s.author}</Text>
              <Text fontSize={11} color={t.secondary} numberOfLines={1}>{ch?.title ?? ''}</Text>
            </View>
            <SymbolButton name="info.circle" label="Show Details" size="regular" onPress={() => nav.push({ kind: 'item', id: s.itemId })} />
          </View>
          <Scrubber t={t} p={p} />
          {p.error ? <Text fontSize={12} color={t.red}>{p.error}</Text> : null}
          <Transport p={p} />
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="speaker.fill" size={11} color={t.secondary} />
            <View layout={{ flex: 1 }}>
              <Slider value={p.volume} min={0} max={1} continuous size="small" accessibilityLabel="Volume" onValueChange={p.setVolume} />
            </View>
            <Icon name="speaker.wave.3.fill" size={13} color={t.secondary} />
          </View>
          <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <SpeedPopUp p={p} />
            <View layout={{ flexDirection: 'row', gap: 4 }}>
              <Button symbolName="list.bullet" role="toggle" pressed={chapters} variant="borderless" accessibilityLabel="Chapters" tooltip={chapters ? 'Hide Chapters' : 'Show Chapters'} onPressedChange={setChapters} />
              <SymbolButton name="pip.enter" label="Mini Player" size="regular" onPress={openMiniPlayer} />
            </View>
          </View>
        </View>
      </View>
      {chapters && s.chapters.length ? (
        <View layout={{ width: 320 }}>
          <View layout={{ width: 1, position: 'absolute', left: 0, top: 0, bottom: 0 }} style={{ background: t.separator }} />
          <Table
            columns={CHAPTER_COLUMNS}
            rows={s.chapters.map((c, i) => ({ id: String(i), cells: [c.title, clock(c.start)], bold: i === ci }))}
            selectedId={String(ci)}
            rowHeight={26}
            accessibilityLabel="Chapters"
            layout={{ flex: 1 }}
            onActivate={(id) => { const c = s.chapters[Number(id)]; if (c) p.seek(c.start) }}
          />
        </View>
      ) : null}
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
    <View layout={{ paddingHorizontal: 10, paddingVertical: 8, gap: 6 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View gestureRecognizers={open} layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Cover src={s.cover} size={34} radius={4} shadow={false} />
          <View layout={{ flex: 1 }}>
            <Text fontSize={12} fontWeight="semibold" color={t.label} numberOfLines={1}>{s.title}</Text>
            <Text fontSize={11} color={t.secondary} numberOfLines={1}>{s.author}</Text>
          </View>
        </View>
        <SymbolButton name={p.playing ? 'pause.fill' : 'play.fill'} label={p.playing ? 'Pause' : 'Play'} size="regular" onPress={p.toggle} />
      </View>
      <ProgressIndicator value={Math.min(1, progress)} max={1} size="small" accessibilityLabel="Progress" tooltip={percentText(progress)} />
    </View>
  )
}
