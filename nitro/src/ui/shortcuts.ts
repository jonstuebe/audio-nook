// The menu bar (app.contract's commands), laid out as a macOS media app's: Find in Edit; View for
// the library's pages, grid or list, sort and filter (with checkmarks); Playback for play/pause,
// skipping, chapters, speed and volume; Go for back and the sidebar's sections; and the Mini Player
// in Window. Space plays and pauses except on the Search page, where a bare Space belongs to the
// field.
import { useEffect, useRef } from 'react'
import { DesktopMenu, isMacOS, type MenuItem } from 'nitro-ui-desktop'
import { NookSystem } from 'app-nookkit'

export type LibraryTabId = 'books' | 'series' | 'authors' | 'collections'

export type Commands = {
  togglePlay: () => void
  skip: (by: number) => void
  chapter: (step: -1 | 1) => void
  back: () => void
  find: () => void
  section: (n: number) => void
  showPlayer: () => void
  miniPlayer: () => void
  rate: (step: -1 | 1) => void
  setRate: (rate: number) => void
  volume: (step: number) => void
  layout: (v: 'grid' | 'list') => void
  sort: (v: string) => void
  filter: (v: string) => void
  tab: (v: LibraryTabId) => void
}

export type MenuState = {
  space: boolean
  canGoBack: boolean
  sections: string[]
  layout: 'grid' | 'list'
  sort: string
  filter: string
  tab: string
  rate: number
  playing: boolean
  hasSession: boolean
}

const SORTS = [
  { id: 'title', label: 'Title' },
  { id: 'author', label: 'Author' },
  { id: 'added', label: 'Recently Added' },
  { id: 'progress', label: 'Progress' },
]
const FILTERS = [
  { id: 'all', label: 'All Books' },
  { id: 'in-progress', label: 'In Progress' },
  { id: 'finished', label: 'Finished' },
  { id: 'not-started', label: 'Not Started' },
  { id: 'downloaded', label: 'Downloaded' },
]
const TABS: { id: LibraryTabId; label: string }[] = [
  { id: 'books', label: 'Books' },
  { id: 'series', label: 'Series' },
  { id: 'authors', label: 'Authors' },
  { id: 'collections', label: 'Collections' },
]
const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3]

export function useShortcuts(commands: Commands, s: MenuState) {
  const latest = useRef(commands)
  latest.current = commands
  const key = JSON.stringify(s)
  useEffect(() => {
    const c = () => latest.current
    const menu: MenuItem[] = [
      { label: 'Audio Nook', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] },
      { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, { type: 'separator' }, { id: 'find', label: 'Find', shortcut: 'Cmd+F', onClick: () => c().find() }] },
      {
        label: 'View',
        submenu: [
          ...TABS.map((x, i): MenuItem => ({ id: `tab-${x.id}`, label: x.label, shortcut: `Ctrl+Cmd+${i + 1}`, checked: s.tab === x.id, onClick: () => c().tab(x.id) })),
          { type: 'separator' },
          { id: 'as-grid', label: 'as Grid', shortcut: 'Alt+Cmd+1', checked: s.layout === 'grid', onClick: () => c().layout('grid') },
          { id: 'as-list', label: 'as List', shortcut: 'Alt+Cmd+2', checked: s.layout === 'list', onClick: () => c().layout('list') },
          { type: 'separator' },
          { id: 'sort', label: 'Sort By', enabled: true, submenu: SORTS.map((x): MenuItem => ({ id: `sort-${x.id}`, label: x.label, checked: s.sort === x.id, onClick: () => c().sort(x.id) })) },
          { id: 'show', label: 'Show', enabled: true, submenu: FILTERS.map((x): MenuItem => ({ id: `filter-${x.id}`, label: x.label, checked: s.filter === x.id, onClick: () => c().filter(x.id) })) },
          { type: 'separator' },
          { role: 'toggleFullscreen' },
        ],
      },
      {
        label: 'Playback',
        submenu: [
          { id: 'play', label: s.playing ? 'Pause' : 'Play', shortcut: s.space ? 'Space' : '', enabled: s.hasSession, onClick: () => c().togglePlay() },
          { type: 'separator' },
          { id: 'back30', label: 'Skip Back 30 Seconds', shortcut: 'Cmd+Left', enabled: s.hasSession, onClick: () => c().skip(-30) },
          { id: 'fwd30', label: 'Skip Forward 30 Seconds', shortcut: 'Cmd+Right', enabled: s.hasSession, onClick: () => c().skip(30) },
          { type: 'separator' },
          { id: 'prevch', label: 'Previous Chapter', shortcut: 'Alt+Cmd+Left', enabled: s.hasSession, onClick: () => c().chapter(-1) },
          { id: 'nextch', label: 'Next Chapter', shortcut: 'Alt+Cmd+Right', enabled: s.hasSession, onClick: () => c().chapter(1) },
          { type: 'separator' },
          {
            id: 'speed',
            label: 'Speed',
            enabled: true,
            submenu: [
              { id: 'faster', label: 'Faster', shortcut: 'Alt+Cmd+Up', onClick: () => c().rate(1) },
              { id: 'slower', label: 'Slower', shortcut: 'Alt+Cmd+Down', onClick: () => c().rate(-1) },
              { type: 'separator' },
              ...RATES.map((r): MenuItem => ({ id: `rate-${r}`, label: `${r}×`, checked: s.rate === r, onClick: () => c().setRate(r) })),
            ],
          },
          { id: 'volup', label: 'Increase Volume', shortcut: 'Cmd+Up', onClick: () => c().volume(0.1) },
          { id: 'voldown', label: 'Decrease Volume', shortcut: 'Cmd+Down', onClick: () => c().volume(-0.1) },
          { type: 'separator' },
          { id: 'nowplaying', label: 'Show Now Playing', shortcut: 'Cmd+P', enabled: s.hasSession, onClick: () => c().showPlayer() },
        ],
      },
      {
        label: 'Go',
        submenu: [
          { id: 'goback', label: 'Back', shortcut: 'Cmd+[', enabled: s.canGoBack, onClick: () => c().back() },
          { type: 'separator' },
          ...s.sections.slice(0, 9).map((label, i): MenuItem => ({ id: `go${i}`, label, shortcut: `Cmd+${i + 1}`, onClick: () => c().section(i) })),
        ],
      },
      { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { id: 'mini', label: 'Mini Player', shortcut: 'Shift+Cmd+M', enabled: s.hasSession, onClick: () => c().miniPlayer() }, { type: 'separator' }, { role: 'front' }] },
    ]
    try {
      DesktopMenu.setApplicationMenu(menu)
      if (isMacOS()) { NookSystem.enableSubmenus(); NookSystem.routeBareKeyEquivalents() }
    } catch (e) {
      console.warn('[menu] could not set the menu bar', e)
    }
    // The Dock icon's menu: the playback controls, while a book is loaded.
    if (isMacOS()) {
      try {
        if (s.hasSession) {
          DesktopMenu.setDockMenu([
            { id: 'dock-play', label: s.playing ? 'Pause' : 'Play', onClick: () => c().togglePlay() },
            { id: 'dock-back', label: 'Skip Back 30 Seconds', onClick: () => c().skip(-30) },
            { id: 'dock-fwd', label: 'Skip Forward 30 Seconds', onClick: () => c().skip(30) },
            { type: 'separator' },
            { id: 'dock-mini', label: 'Mini Player', onClick: () => c().miniPlayer() },
          ])
        } else {
          DesktopMenu.clearDockMenu()
        }
      } catch (e) {
        console.warn('[menu] could not set the Dock menu', e)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => () => { DesktopMenu.resetApplicationMenu(); if (isMacOS()) DesktopMenu.clearDockMenu() }, [])
}
