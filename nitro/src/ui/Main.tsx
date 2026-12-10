// The signed-in window (app.contract's library view): a sidebar of sections, libraries, browse
// pages and playlists; a toolbar with back, the library's Books/Series/Authors/Collections
// switch, layout, sort and filter; and the page the sidebar and the stack choose. A book's
// detail, the player, an author, a series or a collection push onto the stack.
import { useEffect, useMemo, useRef, useState } from 'react'
import { DesktopDialog, DesktopShell, PopUpButton, SourceList, WindowToolbar, type MenuItem, type SourceListItem, type ToolbarItemConfig } from 'nitro-ui-desktop'
import { View, type ViewRef } from 'nitro-ui-renderer'
import { EffectView, NookSystem, type NookDownloadRow } from 'app-nookkit'
import type { Book, DownloadInfo, Library, Session } from '../data/types'
import { abs, downloadFolder, prefs } from '../platform'
import { Icon } from './Cover'
import { useResource } from './hooks'
import { PlayerProvider, usePlayer } from './player'
import { useTheme } from './theme'
import { downloadStatus, useDownloads, DownloadsProvider } from './downloads'
import type { BookActions } from './Library'
import { AuthorScreen, AuthorsScreen, BooksScreen, CollectionScreen, CollectionsScreen, DownloadsScreen, HomeScreen, PlaylistScreen, SearchScreen, SeriesListScreen, SeriesScreen } from './screens'
import { DetailScreen } from './Detail'
import { NowPlaying, RATES, SidebarNowPlaying } from './NowPlaying'
import { useShortcuts } from './shortcuts'
import { openMiniPlayer } from './MiniPlayer'

export type Route =
  | { kind: 'item'; id: string }
  | { kind: 'player' }
  | { kind: 'author'; id: string }
  | { kind: 'series'; id: string }
  | { kind: 'collection'; id: string }

export type Section = 'home' | 'search' | 'downloads' | `library:${string}` | `playlist:${string}`
export type LibraryTab = 'books' | 'series' | 'authors' | 'collections'

const TABS: { id: LibraryTab; label: string }[] = [
  { id: 'books', label: 'Books' },
  { id: 'series', label: 'Series' },
  { id: 'authors', label: 'Authors' },
  { id: 'collections', label: 'Collections' },
]
const SORTS = [
  { id: 'title', label: 'Title' },
  { id: 'author', label: 'Author' },
  { id: 'added', label: 'Recently Added' },
  { id: 'progress', label: 'Progress' },
]
export { SORTS }
export const FILTERS = [
  { id: 'all', label: 'All Books' },
  { id: 'in-progress', label: 'In Progress' },
  { id: 'finished', label: 'Finished' },
  { id: 'not-started', label: 'Not Started' },
  { id: 'downloaded', label: 'Downloaded' },
]

const librarySymbol = (icon: string) =>
  icon === 'audiobookshelf' || icon === 'headphones' ? 'headphones' : icon === 'star' || icon === 'sparkles' ? 'sparkles' : icon === 'database' ? 'cylinder' : icon === 'books' ? 'books.vertical' : 'headphones'

export function Main(props: { session: Session; onSignOut: () => void }) {
  return (
    <DownloadsProvider>
      <PlayerProvider>
        <Window {...props} />
      </PlayerProvider>
    </DownloadsProvider>
  )
}

export type Nav = {
  server: string
  libraryId: string
  section: Section
  push: (r: Route) => void
  back: () => void
  go: (s: Section) => void
  actions: BookActions
}

function Window({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const t = useTheme()
  const player = usePlayer()
  const downloads = useDownloads()
  const server = session.server
  // Reopen on the page last shown, except Search: its query isn't kept, so it would open empty.
  const [section, setSection] = useState<Section>(() => {
    const saved = prefs.get<Section>('section', 'home')
    return saved === 'search' ? 'home' : saved
  })
  const [stack, setStack] = useState<Route[]>([])
  const [tab, setTab] = useState<LibraryTab>(() => prefs.get('tab', 'books'))
  const [sort, setSort] = useState(() => prefs.get('sort', 'title'))
  const [filter, setFilter] = useState(() => prefs.get('filter', 'all'))
  const [layout, setLayout] = useState<'grid' | 'list'>(() => prefs.get('layout', 'grid'))
  const [query, setQuery] = useState('')
  // The page Search was opened from, so Back can return to it.
  const [beforeSearch, setBeforeSearch] = useState<Section | null>(null)
  // Opening Search changes the toolbar's items, and the toolbar is rebuilt; the field is focused
  // again after that so typing can carry on refining the results.
  const refocusSearch = useRef(false)
  useEffect(() => {
    if (section === 'search' && refocusSearch.current) {
      refocusSearch.current = false
      NookSystem.focusToolbarSearch()
    }
  }, [section])

  const libraries = useResource(() => abs.libraries(server), [server])
  const playlists = useResource(() => abs.playlists(server), [server])
  const libs: Library[] = libraries.data ?? []
  const chosenLibrary = section.startsWith('library:') ? section.slice(8) : prefs.get('library', '')
  const libraryId = libs.find((l) => l.id === chosenLibrary)?.id ?? libs[0]?.id ?? ''
  const home = useResource(() => abs.home(server, libraryId), [server, libraryId, player.session?.id])
  const inProgress = home.data?.shelves.find((s) => s.id === 'continue-listening')?.books.length ?? 0

  useEffect(() => { prefs.set('section', section) }, [section])
  useEffect(() => { if (libraryId) prefs.set('library', libraryId) }, [libraryId])

  const go = (s: Section) => {
    if (s === 'search' && section !== 'search') setBeforeSearch(section)
    if (s !== 'search') { setBeforeSearch(null); setQuery('') }
    setSection(s)
    setStack([])
  }
  const push = (r: Route) => setStack((st) => [...st, r])
  // Back pops a drilled-in page, or leaves Search for the page it was opened from.
  const canGoBack = stack.length > 0 || (section === 'search' && beforeSearch !== null)
  const back = () => {
    if (stack.length) setStack((st) => st.slice(0, -1))
    else if (section === 'search' && beforeSearch) go(beforeSearch)
  }

  // A book's download items, by where its download is.
  const downloadItems = (id: string, d: DownloadInfo | undefined): MenuItem[] => {
    if (!d) return [{ id: 'download', type: 'normal', label: 'Download', onClick: () => void downloads.start(id) }]
    if (d.state === 'done') return [{ id: 'remove', type: 'normal', label: 'Remove Download', onClick: () => void downloads.remove(id) }]
    return [
      d.state === 'paused' || d.state === 'failed'
        ? { id: 'resume-dl', type: 'normal', label: d.state === 'failed' ? 'Retry Download' : 'Resume Download', onClick: () => void downloads.resume(id) }
        : { id: 'pause-dl', type: 'normal', label: 'Pause Download', onClick: () => void downloads.pause(id) },
      { id: 'cancel-dl', type: 'normal', label: 'Cancel Download', onClick: () => void downloads.remove(id) },
    ]
  }

  const menu = (book: Book): MenuItem[] => {
    const d = downloads.byId[book.id]
    return [
      { id: 'play', type: 'normal', label: player.session?.itemId === book.id ? 'Resume' : 'Play', onClick: () => void player.play(book.id) },
      { id: 'detail', type: 'normal', label: 'Show Details', onClick: () => push({ kind: 'item', id: book.id }) },
      { id: 's1', type: 'separator' },
      book.progress >= 1
        ? { id: 'unfinish', type: 'normal', label: 'Mark as Not Finished', onClick: () => void abs.markFinished(book.id, false).then(refreshAll) }
        : { id: 'finish', type: 'normal', label: 'Mark as Finished', onClick: () => void abs.markFinished(book.id, true).then(refreshAll) },
      ...downloadItems(book.id, d),
      { id: 's2', type: 'separator' },
      { id: 'author', type: 'normal', label: 'Go to Author', onClick: () => void abs.search(server, libraryId, book.author).then((r) => { const a = r.authors[0]; if (a) push({ kind: 'author', id: a.id }) }) },
      { id: 'series', type: 'normal', label: 'Show in Series', enabled: !!book.series, onClick: () => void abs.findSeries(book.id).then((s) => { if (s.id) push({ kind: 'series', id: s.id }) }) },
    ]
  }
  const [epoch, setEpoch] = useState(0)
  const refreshAll = () => { setEpoch((e) => e + 1); home.reload() }

  const actions: BookActions = {
    open: (id) => push({ kind: 'item', id }),
    play: (id) => { void player.play(id) },
    menu,
  }
  const nav: Nav = { server, libraryId, section, push, back, go, actions }

  const sectionIds: Section[] = ['home', 'downloads', ...libs.map((l) => `library:${l.id}` as Section)]
  useShortcuts({
    togglePlay: player.toggle,
    skip: player.skip,
    chapter: player.chapter,
    back,
    find: () => NookSystem.focusToolbarSearch(),
    section: (i) => { const s = sectionIds[i]; if (s) go(s) },
    showPlayer: () => { if (player.session) push({ kind: 'player' }) },
    miniPlayer: () => { if (player.session) openMiniPlayer() },
    rate: (step) => {
      const i = RATES.indexOf(player.rate)
      const next = RATES[Math.max(0, Math.min(RATES.length - 1, (i < 0 ? 1 : i) + step))]
      if (next !== undefined) player.setRate(next)
    },
    setRate: (r) => player.setRate(r),
    volume: (step) => player.setVolume(Math.max(0, Math.min(1, player.volume + step))),
    layout: (v) => { setLayout(v); prefs.set('layout', v) },
    sort: (v) => { setSort(v); prefs.set('sort', v) },
    filter: (v) => { setFilter(v); prefs.set('filter', v) },
    tab: (v) => { setTab(v); prefs.set('tab', v); if (!section.startsWith('library:')) go(`library:${libraryId}`) },
  }, {
    space: section !== 'search',
    canGoBack,
    sections: ['Listen Now', 'Downloads', ...libs.map((l) => l.name)],
    layout, sort, filter, tab, rate: player.rate, playing: player.playing, hasSession: !!player.session,
  })

  // The sidebar's rows, as sidebar.contract lists them.
  const items = useMemo<SourceListItem[]>(() => {
    const rows: SourceListItem[] = [
      { id: 'top', label: 'Audio Nook', isSection: true },
      { id: 'home', parentId: 'top', label: 'Listen Now', symbolName: 'headphones', badge: inProgress ? String(inProgress) : undefined },
      { id: 'downloads', parentId: 'top', label: 'Downloads', symbolName: 'arrow.down', badge: downloads.doneCount ? String(downloads.doneCount) : undefined },
      { id: 'libs', label: 'Libraries', isSection: true },
      ...libs.map((l) => ({ id: `library:${l.id}`, parentId: 'libs', label: l.name, symbolName: librarySymbol(l.icon) })),
      { id: 'browse', label: 'Browse', isSection: true },
      { id: 'browse:series', parentId: 'browse', label: 'Series', symbolName: 'square.stack.3d.up' },
      { id: 'browse:authors', parentId: 'browse', label: 'Authors', symbolName: 'person.2' },
      { id: 'browse:collections', parentId: 'browse', label: 'Collections', symbolName: 'rectangle.stack' },
    ]
    const pls = playlists.data ?? []
    if (pls.length) {
      rows.push({ id: 'pls', label: 'Playlists', isSection: true })
      rows.push(...pls.map((p) => ({ id: `playlist:${p.id}`, parentId: 'pls', label: p.name, symbolName: 'music.note.list', badge: String(p.count) })))
    }
    return rows
  }, [libs, playlists.data, inProgress, downloads.doneCount])

  const top = stack[stack.length - 1]
  const inLibrary = section.startsWith('library:') && !top
  const sectionTitle =
    section === 'home' ? 'Listen Now'
      : section === 'search' ? 'Search'
        : section === 'downloads' ? 'Downloads'
          : section.startsWith('playlist:') ? (playlists.data ?? []).find((p) => `playlist:${p.id}` === section)?.name ?? 'Playlist'
            : libs.find((l) => l.id === libraryId)?.name ?? 'Library'

  // The Downloads popover's rows: running, queued and paused first in queue order, then the
  // finished and failed ones not yet cleared, newest first.
  const popoverRows = useMemo<NookDownloadRow[]>(() => {
    const order = (d: DownloadInfo) => (d.state === 'done' ? 2 : d.state === 'failed' ? 1 : 0)
    return downloads.list
      .filter((d) => !(d.state === 'done' && d.cleared))
      .sort((a, b) => order(a) - order(b) || (order(a) === 0 ? a.addedAt - b.addedAt : b.finishedAt - a.finishedAt))
      .map((d) => ({
        id: d.id, title: d.title, cover: d.cover, state: d.state,
        status: downloadStatus(d, downloads.secondsLeft(d.id)),
        progress: d.state === 'done' || d.state === 'failed' ? -2 : d.state === 'queued' && !d.received ? -1 : d.progress,
      }))
  }, [downloads])
  const showDownloads = popoverRows.length > 0
  useEffect(() => { NookSystem.updateDownloadsPopover(popoverRows) }, [popoverRows])
  useEffect(() => { if (!showDownloads) NookSystem.closeDownloadsPopover() }, [showDownloads])
  // The toolbar button's ring: overall progress while anything is queued or downloading.
  const ring = downloads.overall.total > 0 ? downloads.overall.received / downloads.overall.total : -1
  useEffect(() => { NookSystem.setToolbarItemProgress('downloads', showDownloads ? ring : -1) }, [ring, showDownloads])
  const onDownloadAction = (id: string, action: string) => {
    if (action === 'clear') void downloads.clearFinished()
    else if (action === 'pause') void downloads.pause(id)
    else if (action === 'resume') void downloads.resume(id)
    else if (action === 'cancel') void downloads.remove(id)
    else if (action === 'show') { try { DesktopShell.revealInFileManager(downloadFolder(id)) } catch (e) { console.warn('[downloads] could not show in Finder', e) } }
    else if (action === 'open') { NookSystem.closeDownloadsPopover(); push({ kind: 'item', id }) }
  }
  const downloadAction = useRef(onDownloadAction)
  downloadAction.current = onDownloadAction

  const toolbar = useMemo<ToolbarItemConfig[]>(() => {
    const list: ToolbarItemConfig[] = [
      { id: 'flex1', kind: 'flexibleSpace' },
    ]
    // Shown only when there is somewhere to go back to, as in Music.
    if (canGoBack) list.unshift({ id: 'back', kind: 'button', label: 'Back', symbolName: 'chevron.left', navigational: true, tooltip: 'Back' })
    if (inLibrary) {
      list.push({ id: 'tabs', kind: 'segmented', label: 'Browse', segments: TABS.map((x) => ({ id: x.id, label: x.label })), selectedSegmentIndex: TABS.findIndex((x) => x.id === tab) })
      list.push({ id: 'flex2', kind: 'flexibleSpace' })
      if (tab === 'books') {
        list.push({ id: 'layout', kind: 'segmented', label: 'View', segments: [{ id: 'Grid', symbolName: 'square.grid.2x2', tooltip: 'as Grid' }, { id: 'List', symbolName: 'list.bullet', tooltip: 'as List' }], selectedSegmentIndex: layout === 'list' ? 1 : 0 })
        list.push({ id: 'sort', kind: 'menu', label: 'Sort', symbolName: 'arrow.up.arrow.down', menuItems: SORTS, selectedMenuItemId: sort })
        list.push({ id: 'filter', kind: 'menu', label: 'Filter', symbolName: filter === 'all' ? 'line.3.horizontal.decrease' : 'line.3.horizontal.decrease.circle.fill', menuItems: FILTERS, selectedMenuItemId: filter })
      }
    }
    if (player.session && top?.kind !== 'player') {
      list.push({ id: 'nowplaying', kind: 'button', label: 'Now Playing', symbolName: 'waveform', tooltip: 'Show Now Playing' })
    }
    // Downloads sits just left of Search, as in Safari, and like Safari's it appears once something
    // has been downloaded and goes when the list is cleared.
    if (showDownloads) list.push({ id: 'downloads', kind: 'button', label: 'Downloads', symbolName: 'arrow.down.circle', tooltip: 'Show Downloads' })
    // Search sits at the far right, as in Music and Mail.
    list.push({ id: 'search', kind: 'search', label: 'Search', placeholder: 'Search', searchValue: query, tooltip: 'Search the library' })
    return list
  }, [canGoBack, inLibrary, tab, layout, sort, filter, player.session, top?.kind, query, showDownloads])

  let page: React.ReactNode
  if (top?.kind === 'item') page = <DetailScreen key={top.id} id={top.id} nav={nav} />
  else if (top?.kind === 'player') page = <NowPlaying nav={nav} />
  else if (top?.kind === 'author') page = <AuthorScreen key={top.id} id={top.id} nav={nav} />
  else if (top?.kind === 'series') page = <SeriesScreen key={top.id} id={top.id} nav={nav} />
  else if (top?.kind === 'collection') page = <CollectionScreen key={top.id} id={top.id} nav={nav} />
  else if (section === 'home') page = <HomeScreen home={home} nav={nav} />
  else if (section === 'search') page = <SearchScreen query={query} nav={nav} />
  else if (section === 'downloads') page = <DownloadsScreen nav={nav} />
  else if (section.startsWith('playlist:')) page = <PlaylistScreen key={section} id={section.slice(9)} nav={nav} />
  else if (tab === 'series') page = <SeriesListScreen nav={nav} title={sectionTitle} />
  else if (tab === 'authors') page = <AuthorsScreen nav={nav} title={sectionTitle} />
  else if (tab === 'collections') page = <CollectionsScreen nav={nav} title={sectionTitle} />
  else page = <BooksScreen key={`${libraryId}:${epoch}`} nav={nav} title={sectionTitle} sort={sort} filter={filter} layout={layout} onClearFilter={() => { setFilter('all'); prefs.set('filter', 'all') }} />

  return (
    <View layout={{ flex: 1, flexDirection: 'row' }} style={{ background: t.canvas }}>
      <WindowToolbar
        title={top?.kind === 'player' ? 'Now Playing' : sectionTitle}
        items={toolbar}
        onItemPress={(id) => {
          if (id === 'back') back()
          if (id === 'nowplaying') push({ kind: 'player' })
          if (id === 'downloads') NookSystem.toggleDownloadsPopover('downloads', popoverRows, (row, action) => downloadAction.current(row, action))
        }}
        onSegmentSelect={(id, i) => {
          if (id === 'layout') { const v = i === 1 ? 'list' : 'grid'; setLayout(v); prefs.set('layout', v); return }
          const v = TABS[i]?.id ?? 'books'
          setTab(v)
          prefs.set('tab', v)
        }}
        // Results update as you type once Search is open. From any other page, Return opens it:
        // opening it mid-word rebuilds the toolbar under the field and drops the next keystrokes.
        onSearchChange={(_, v) => {
          setQuery(v)
        }}
        onSearchSubmit={(_, v) => {
          setQuery(v)
          if (v && section !== 'search') { refocusSearch.current = true; go('search') }
        }}
        onMenuSelect={(id, value) => {
          if (id === 'sort') { setSort(value); prefs.set('sort', value) }
          if (id === 'filter') { setFilter(value); prefs.set('filter', value) }
        }}
      />
      <EffectView material="sidebar" layout={{ width: 230, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 6, gap: 8 }}>
        <SourceList
          items={items}
          // The source list can't show an empty selection, so Search keeps the page it was opened
          // from selected, as Mail keeps its mailbox while searching.
          selectedId={(() => { const s = section === 'search' ? beforeSearch ?? 'home' : section; return s.startsWith('library:') && tab !== 'books' ? `browse:${tab}` : s })()}
          onSelect={(id) => {
            if (id.startsWith('browse:')) {
              const v = id.slice(7) as LibraryTab
              setTab(v)
              prefs.set('tab', v)
              go(`library:${libraryId}`)
            } else {
              if (id.startsWith('library:')) { setTab('books'); prefs.set('tab', 'books') }
              go(id as Section)
            }
          }}
          layout={{ flex: 1 }}
          accessibilityLabel="Sidebar"
        />
        {player.session ? <SidebarNowPlaying onOpen={() => push({ kind: 'player' })} /> : null}
        <AccountMenu username={session.username} server={server} onSignOut={onSignOut} />
      </EffectView>
      <View layout={{ width: 1 }} style={{ background: t.separator }} />
      <View layout={{ flex: 1 }} style={{ background: t.content }}>{page}</View>
    </View>
  )
}

const ACCOUNT_LAYOUT = { width: 210 }

/** The account at the sidebar's foot: a pull-down button naming the user, with Sign Out. */
function AccountMenu({ username, server, onSignOut }: { username: string; server: string; onSignOut: () => void }) {
  const ref = useRef<ViewRef | null>(null)
  const host = server.replace(/^https?:\/\//, '')
  // Kept stable across renders, so the menu isn't rebuilt each time the sidebar renders.
  const options = useMemo(() => [
    { id: 'server', label: host, symbolName: 'server.rack', disabled: true },
    { id: 'sep', label: '', isSeparator: true },
    { id: 'signout', label: 'Sign Out…', symbolName: 'rectangle.portrait.and.arrow.right' },
  ], [host])
  return (
    <View ref={ref} layout={ACCOUNT_LAYOUT}>
      <PopUpButton
        pullsDown
        placeholder={username}
        options={options}
        layout={ACCOUNT_LAYOUT}
        tooltip={`${username} on ${host}`}
        accessibilityLabel="Account"
        onSelect={(id) => {
          if (id !== 'signout') return
          void DesktopDialog.showMessageBox({
            title: `Sign out of ${host}?`,
            message: 'Downloaded books stay on this Mac.',
            style: 'warning',
            buttons: ['Sign Out', 'Cancel'],
            parentView: ref.current ?? undefined,
          }).then((r) => { if (r.buttonIndex === 0) onSignOut() })
        }}
      />
    </View>
  )
}
