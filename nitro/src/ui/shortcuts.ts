// The menu bar (app.contract's commands): playback in Controls, sections in Go, Find in Edit and the
// Mini Player in Window, each with the Exact app's shortcut. Space plays and pauses except on the
// Search page, where a bare Space belongs to the field.
import { useEffect, useRef } from 'react'
import { DesktopMenu, type MenuItem } from 'nitro-ui-desktop'

export type Commands = {
  togglePlay: () => void
  skip: (by: number) => void
  chapter: (step: -1 | 1) => void
  back: () => void
  find: () => void
  section: (n: number) => void
  showPlayer: () => void
  miniPlayer: () => void
}

export function useShortcuts(commands: Commands, opts: { space: boolean; sections: string[] }) {
  const latest = useRef(commands)
  latest.current = commands
  const key = `${opts.space}|${opts.sections.join('\u0000')}`
  useEffect(() => {
    const c = () => latest.current
    const menu: MenuItem[] = [
      { label: 'Audio Nook', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] },
      { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, { type: 'separator' }, { id: 'find', label: 'Find in Library', shortcut: 'Cmd+F', onClick: () => c().find() }] },
      {
        label: 'Controls',
        submenu: [
          { id: 'play', label: 'Play/Pause', shortcut: opts.space ? 'Space' : '', onClick: () => c().togglePlay() },
          { type: 'separator' },
          { id: 'back30', label: 'Skip Back 30 Seconds', shortcut: 'Cmd+Left', onClick: () => c().skip(-30) },
          { id: 'fwd30', label: 'Skip Forward 30 Seconds', shortcut: 'Cmd+Right', onClick: () => c().skip(30) },
          { type: 'separator' },
          { id: 'prevch', label: 'Previous Chapter', shortcut: 'Alt+Cmd+Left', onClick: () => c().chapter(-1) },
          { id: 'nextch', label: 'Next Chapter', shortcut: 'Alt+Cmd+Right', onClick: () => c().chapter(1) },
          { type: 'separator' },
          { id: 'nowplaying', label: 'Show Now Playing', shortcut: 'Cmd+P', onClick: () => c().showPlayer() },
        ],
      },
      {
        label: 'Go',
        submenu: [
          { id: 'goback', label: 'Back', shortcut: 'Cmd+[', onClick: () => c().back() },
          { type: 'separator' },
          ...opts.sections.slice(0, 9).map((label, i): MenuItem => ({ id: `go${i}`, label, shortcut: `Cmd+${i + 1}`, onClick: () => c().section(i) })),
        ],
      },
      { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { id: 'mini', label: 'Mini Player', shortcut: 'Shift+Cmd+M', onClick: () => c().miniPlayer() }, { type: 'separator' }, { role: 'front' }] },
    ]
    try {
      DesktopMenu.setApplicationMenu(menu)
    } catch (e) {
      console.warn('[menu] could not set the menu bar', e)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => () => DesktopMenu.resetApplicationMenu(), [])
}
