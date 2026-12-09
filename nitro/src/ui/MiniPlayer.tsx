// The Mini Player (MiniPlayer.swift in the Exact app): a small window that floats above others
// with the cover, title, chapter, the transport and the scrubber. It reads the main window's
// player through useSharedPlayer, since each window is its own React tree.
import { useEffect, useRef } from 'react'
import { createDesktopWindow, type DesktopWindow } from 'nitro-ui-desktop'
import { Text, View, type ViewRef } from 'nitro-ui-renderer'
import { Cover } from './Cover'
import { IconButton, Scrubber, Transport } from './NowPlaying'
import { chapterIndex, useSharedPlayer } from './player'
import { useTheme } from './theme'

let mini: DesktopWindow | undefined

export function openMiniPlayer() {
  if (mini) {
    mini.close()
    return
  }
  mini = createDesktopWindow(
    { title: 'Mini Player', width: 320, height: 210, resizable: false, minimizable: false, alwaysOnTop: true, titleBarStyle: 'hiddenInset', vibrancy: 'hud', frameAutosaveName: 'MiniPlayer' },
    (win) => <MiniPlayer win={win} />,
  )
  const closed = mini.onClose(() => {
    closed.remove()
    mini = undefined
  })
}

function MiniPlayer({ win }: { win: DesktopWindow }) {
  const t = useTheme()
  const p = useSharedPlayer()
  const drag = useRef<ViewRef | null>(null)
  useEffect(() => {
    const region = drag.current ? win.addDragRegion(drag.current) : undefined
    return () => region?.remove()
  }, [win])
  const s = p?.session
  return (
    <View layout={{ flex: 1, padding: 14, paddingTop: 30, gap: 10 }}>
      <View ref={drag} layout={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        {s ? <Cover src={s.cover} size={56} radius={6} shadow={false} title={s.title} /> : null}
        <View layout={{ flex: 1, gap: 1 }}>
          <Text fontSize={13} fontWeight="bold" color={t.label} numberOfLines={1}>{s?.title ?? 'Nothing Playing'}</Text>
          <Text fontSize={11} color={t.secondary} numberOfLines={1}>{s?.author ?? ''}</Text>
          <Text fontSize={11} color={t.secondary} numberOfLines={1}>{s ? s.chapters[chapterIndex(s, p!.position)]?.title ?? '' : ''}</Text>
        </View>
        <IconButton name="pip.exit" size={14} color={t.secondary} label="Close Mini Player" onPress={() => win.close()} box={24} />
      </View>
      {p && s ? (
        <>
          <Scrubber t={t} p={p} />
          <Transport t={t} p={p} big={false} />
        </>
      ) : null}
    </View>
  )
}
