// The pages the sidebar chooses and the group pages a card pushes (app.contract's tab and route
// bodies): Listen Now's shelves, a library's books, series, authors and collections, search,
// downloads, playlists, and an author's, series' or collection's books.
import { useRef, useState } from 'react'
import { Button, DesktopDialog, DesktopMenu, DesktopShell, type MenuItem } from 'nitro-ui-desktop'
import { Image, Text, View, type ViewRef } from 'nitro-ui-renderer'
import { Table } from 'app-nookkit'
import type { Book, Home } from '../data/types'
import { paragraphs } from '../data/text'
import { abs, downloadFolder } from '../platform'
import { Cover, imageFor } from './Cover'
import { booksText, lengthText, percentText, sizeText } from './format'
import { usePaged, useResource, type Resource } from './hooks'
import { AuthorGrid, BookGrid, BookTable, FillPage, GroupGrid, Message, Page, PageTitle, Shelf } from './Library'
import type { Nav } from './Main'
import { FILTERS } from './Main'
import { downloadStatus, useDownloads } from './downloads'
import { useTheme } from './theme'

const PAGE = 48

function groupFacts(books: Book[]): string {
  const finished = books.filter((b) => b.progress >= 1).length
  return `${booksText(books.length)} · ${lengthText(books.reduce((s, b) => s + b.duration, 0))}${finished ? ` · ${finished} finished` : ''}`
}

function Loading<T>({ r, children }: { r: Resource<T>; children: (data: T) => React.ReactNode }) {
  if (r.data !== undefined) return <>{children(r.data)}</>
  if (r.error) return <Message text={r.error} />
  return <Message text="Loading…" />
}

export function HomeScreen({ home, nav }: { home: Resource<Home>; nav: Nav }) {
  return (
    <Page>
      <PageTitle title="Listen Now" />
      <Loading r={home}>
        {(h) =>
          h.shelves.length === 0 ? (
            <Message text="Nothing to show yet. Start a book from your library." />
          ) : (
            <View layout={{ gap: 24 }}>
              {h.shelves.map((sh) => (
                <Shelf key={sh.id} title={sh.label}>
                  {sh.kind === 'book' ? <BookGrid horizontal books={sh.books} actions={nav.actions} label={sh.label} />
                    : sh.kind === 'series' ? <GroupGrid horizontal cards={sh.series} label={sh.label} onOpen={(id) => nav.push({ kind: 'series', id })} />
                      : <AuthorGrid horizontal authors={sh.authors} onOpen={(id) => nav.push({ kind: 'author', id })} />}
                </Shelf>
              ))}
            </View>
          )
        }
      </Loading>
    </Page>
  )
}

export function BooksScreen({ nav, title, sort, filter, layout, onClearFilter }: {
  nav: Nav; title: string; sort: string; filter: string; layout: 'grid' | 'list'; onClearFilter: () => void
}) {
  // Infinite scrolling: page 0 again whenever the library, sort or filter changes.
  const p = usePaged(
    (page) => abs.libraryItems(nav.server, nav.libraryId, sort, filter, PAGE, page).then((r) => ({ total: r.total, items: r.books })),
    [nav.server, nav.libraryId, sort, filter],
  )
  const filterLabel = FILTERS.find((f) => f.id === filter)?.label ?? ''
  const header = (
    <PageTitle title={title} subtitle={p.loaded ? (filter === 'all' ? booksText(p.total) : `${booksText(p.total)} · ${filterLabel}`) : ''} />
  )
  return (
    <FillPage header={header} loadingMore={p.loadingMore}>
      {!p.loaded ? <Message text={p.error || 'Loading…'} />
        : p.items.length === 0 ? (
          filter !== 'all' ? (
            <View layout={{ alignItems: 'center', gap: 10, paddingVertical: 40 }}>
              <Message text={`No ${filterLabel} Books`} />
              <Button title="Show All Books" onPress={onClearFilter} />
            </View>
          ) : <Message text="This library is empty." />
        ) : layout === 'grid'
          ? <BookGrid key={`grid-${sort}-${filter}`} books={p.items} actions={nav.actions} label={title} onNearEnd={p.loadMore} />
          : <BookTable key={`list-${sort}-${filter}`} books={p.items} actions={nav.actions} label={title} onNearEnd={p.loadMore} />}
    </FillPage>
  )
}

export function SeriesListScreen({ nav, title }: { nav: Nav; title: string }) {
  const p = usePaged(
    (page) => abs.seriesList(nav.server, nav.libraryId, PAGE, page).then((r) => ({ total: r.total, items: r.cards })),
    [nav.server, nav.libraryId],
  )
  return (
    <FillPage header={<PageTitle title="Series" subtitle={p.loaded ? `${p.total} series in ${title}` : ''} />} loadingMore={p.loadingMore}>
      {!p.loaded ? <Message text={p.error || 'Loading…'} />
        : p.items.length ? <GroupGrid cards={p.items} label="Series" onOpen={(id) => nav.push({ kind: 'series', id })} onNearEnd={p.loadMore} />
          : <Message text="No series in this library." />}
    </FillPage>
  )
}

export function AuthorsScreen({ nav, title }: { nav: Nav; title: string }) {
  const r = useResource(() => abs.authors(nav.server, nav.libraryId), [nav.server, nav.libraryId])
  return (
    <FillPage header={<PageTitle title="Authors" subtitle={r.data ? `${r.data.length} authors in ${title}` : ''} />}>
      <Loading r={r}>{(list) => list.length ? <AuthorGrid authors={list} onOpen={(id) => nav.push({ kind: 'author', id })} /> : <Message text="No authors in this library." />}</Loading>
    </FillPage>
  )
}

export function CollectionsScreen({ nav, title }: { nav: Nav; title: string }) {
  const p = usePaged(
    (page) => abs.collections(nav.server, nav.libraryId, PAGE, page).then((r) => ({ total: r.total, items: r.cards })),
    [nav.server, nav.libraryId],
  )
  return (
    <FillPage header={<PageTitle title="Collections" subtitle={p.loaded ? `${p.total} ${p.total === 1 ? 'collection' : 'collections'} in ${title}` : ''} />} loadingMore={p.loadingMore}>
      {!p.loaded ? <Message text={p.error || 'Loading…'} />
        : p.items.length ? <GroupGrid cards={p.items} label="Collections" onOpen={(id) => nav.push({ kind: 'collection', id })} onNearEnd={p.loadMore} />
          : <Message text="No collections in this library." />}
    </FillPage>
  )
}

/** The header an author, series, collection or playlist page opens with. */
function GroupHeader({ title, kind, facts, description, image, covers }: { title: string; kind: string; facts: string; description?: string; image?: string; covers?: string[] }) {
  const t = useTheme()
  const [open, setOpen] = useState(false)
  const paras = description ? paragraphs(description) : []
  return (
    <View layout={{ flexDirection: 'row', gap: 20, marginBottom: 16, alignItems: 'flex-start' }}>
      {image !== undefined ? (
        <View layout={{ width: 112, height: 112, alignItems: 'center', justifyContent: 'center' }} style={{ cornerRadius: 56, background: t.fillStrong }}>
          {image ? <Image image={imageFor(image)} resizeMode="cover" layout={{ width: 112, height: 112 }} style={{ cornerRadius: 56 }} /> : <Text fontSize={36} fontWeight="semibold" color={t.secondary}>{title.split(/\s+/).slice(0, 2).map((w) => w[0]).join('')}</Text>}
        </View>
      ) : covers && covers.length ? (
        <Cover src={covers[0]} size={112} />
      ) : null}
      <View layout={{ flex: 1, gap: 3 }}>
        <Text fontSize={11} fontWeight="semibold" color={t.secondary}>{kind.toUpperCase()}</Text>
        <Text fontSize={22} fontWeight="bold" color={t.label}>{title}</Text>
        <Text fontSize={12} color={t.secondary}>{facts}</Text>
        {paras.length ? (
          <View layout={{ gap: 4, marginTop: 6, maxWidth: 620, alignItems: 'flex-start' }}>
            {(open ? paras : paras.slice(0, 1)).map((p, i) => <Text key={i} fontSize={13} color={t.label} numberOfLines={open ? 0 : 2}>{p}</Text>)}
            {paras.length > 1 || paras[0]!.length > 160 ? <Button title={open ? 'Less' : 'More'} variant="inline" size="small" onPress={() => setOpen((o) => !o)} /> : null}
          </View>
        ) : null}
      </View>
    </View>
  )
}

export function AuthorScreen({ id, nav }: { id: string; nav: Nav }) {
  const r = useResource(() => abs.author(nav.server, id), [nav.server, id])
  return (
    <Loading r={r}>
      {(a) => (
        <FillPage header={
          <View>
            <GroupHeader title={a.name} kind="Author" facts={groupFacts(a.books)} description={a.description} image={a.image} />
            {a.series.length ? <View layout={{ marginBottom: 8 }}><Shelf title="Series"><GroupGrid horizontal cards={a.series} label="Series" onOpen={(sid) => nav.push({ kind: 'series', id: sid })} /></Shelf></View> : null}
          </View>
        }>
          <BookGrid books={a.books} actions={nav.actions} label={`Books by ${a.name}`} />
        </FillPage>
      )}
    </Loading>
  )
}

export function SeriesScreen({ id, nav }: { id: string; nav: Nav }) {
  const r = useResource(() => abs.series(nav.server, nav.libraryId, id), [nav.server, nav.libraryId, id])
  return (
    <Loading r={r}>
      {(s) => {
        const seq = new Map(s.entries.map((e) => [e.book.id, e.sequence]))
        return (
          <FillPage header={<GroupHeader title={s.name} kind="Series" facts={groupFacts(s.entries.map((e) => e.book))} covers={s.entries.map((e) => e.book.cover)} />}>
            <BookGrid books={s.entries.map((e) => e.book)} actions={nav.actions} label={s.name} captions={(b) => (seq.get(b.id) ? `BOOK ${seq.get(b.id)}` : '')} />
          </FillPage>
        )
      }}
    </Loading>
  )
}

export function CollectionScreen({ id, nav }: { id: string; nav: Nav }) {
  const r = useResource(() => abs.collection(nav.server, id), [nav.server, id])
  return (
    <Loading r={r}>
      {(c) => (
        <FillPage header={<GroupHeader title={c.name} kind="Collection" facts={groupFacts(c.books)} description={c.description} covers={c.books.map((b) => b.cover)} />}>
          <BookTable books={c.books} actions={nav.actions} label={c.name} />
        </FillPage>
      )}
    </Loading>
  )
}

export function PlaylistScreen({ id, nav }: { id: string; nav: Nav }) {
  const r = useResource(() => abs.playlist(nav.server, id), [nav.server, id])
  return (
    <Loading r={r}>
      {(c) => (
        <FillPage header={<GroupHeader title={c.name} kind="Playlist" facts={groupFacts(c.books)} description={c.description} covers={c.books.map((b) => b.cover)} />}>
          {c.books.length ? <BookTable books={c.books} actions={nav.actions} label={c.name} /> : <Message text="This playlist is empty." />}
        </FillPage>
      )}
    </Loading>
  )
}

export function SearchScreen({ query, nav }: { query: string; nav: Nav }) {
  const t = useTheme()
  const q = query.trim()
  const r = useResource(() => (q ? abs.search(nav.server, nav.libraryId, q) : Promise.resolve(null)), [nav.server, nav.libraryId, q])
  const res = r.data
  const header = (
    <View>
      <PageTitle title="Search" subtitle={q ? `Results for “${q}”` : 'Type in the search field at the top of the sidebar.'} />
      {res && res.authors.length ? <View layout={{ marginBottom: 8 }}><Shelf title="Authors"><AuthorGrid horizontal authors={res.authors.map((a) => ({ id: a.id, name: a.name, image: "", count: 0 }))} onOpen={(id) => nav.push({ kind: 'author', id })} /></Shelf></View> : null}
      {res && res.books.length ? <Text fontSize={17} fontWeight="bold" color={t.label}>Books</Text> : null}
    </View>
  )
  return (
    <FillPage header={header}>
      {!q ? null : r.error ? <Message text={r.error} /> : !res ? <Message text="Searching…" />
        : res.books.length === 0 && res.authors.length === 0 ? <Message text={`No results for “${q}”.`} />
          : res.books.length ? <BookGrid books={res.books} actions={nav.actions} label="Books" /> : null}
    </FillPage>
  )
}

const DOWNLOAD_COLUMNS = [
  { id: 'cover', title: '', width: 28, minWidth: 28, kind: 'image' },
  { id: 'title', title: 'Title', width: 240, grows: true },
  { id: 'author', title: 'Author', width: 160, secondary: true },
  { id: 'status', title: 'Status', width: 220, secondary: true },
  { id: 'progress', title: 'Progress', width: 80, kind: 'progress' },
  { id: 'size', title: 'Size', width: 80, align: 'right', numeric: true, secondary: true },
]

export function DownloadsScreen({ nav }: { nav: Nav }) {
  const t = useTheme()
  const dl = useDownloads()
  const [selected, setSelected] = useState<string | undefined>()
  const total = dl.list.filter((d) => d.state === 'done').reduce((s, d) => s + d.bytes, 0)
  const chosen = dl.list.find((d) => d.id === selected)
  const status = (d: (typeof dl.list)[number]) =>
    d.state === 'done' ? `${percentText(d.listened)} listened` : downloadStatus(d, dl.secondsLeft(d.id))
  const inFlight = (d: (typeof dl.list)[number]) => d.state !== 'done' && d.state !== 'failed'
  const page = useRef<ViewRef | null>(null)
  const reveal = (id: string) => {
    try { DesktopShell.revealInFileManager(downloadFolder(id)) } catch (e) { console.warn('[downloads] could not show in Finder', e) }
  }
  // Removing a finished download deletes its files, so ask first, as a sheet on the main window.
  const remove = (id: string) => {
    const d = dl.list.find((x) => x.id === id)
    if (!d) return
    if (inFlight(d)) { void dl.remove(id); return }
    void DesktopDialog.showMessageBox({
      title: `Remove the download of “${d.title}”?`,
      message: `${d.bytes ? sizeText(d.bytes) : 'Its files'} will be deleted from this Mac. You can still stream it from the server.`,
      style: 'warning',
      buttons: ['Remove', 'Cancel'],
      parentView: page.current ?? undefined,
    }).then((r) => { if (r.buttonIndex === 0) void dl.remove(id) })
  }
  const menuFor = (id: string): MenuItem[] => {
    const d = dl.list.find((x) => x.id === id)
    if (!d) return []
    return [
      { id: 'play', label: 'Play', enabled: d.state === 'done', onClick: () => nav.actions.play(d.id) },
      { id: 'detail', label: 'Show Details', onClick: () => nav.actions.open(d.id) },
      { type: 'separator' },
      ...(d.state === 'failed' ? [{ id: 'retry', label: 'Retry Download', onClick: () => void dl.resume(d.id) }] : []),
      ...(d.state === 'paused' ? [{ id: 'resume', label: 'Resume Download', onClick: () => void dl.resume(d.id) }] : []),
      ...(d.state === 'downloading' || d.state === 'queued' ? [{ id: 'pause', label: 'Pause Download', onClick: () => void dl.pause(d.id) }] : []),
      ...(d.state === 'done' ? [{ id: 'finder', label: 'Show in Finder', onClick: () => reveal(d.id) }] : []),
      { id: 'remove', label: inFlight(d) ? 'Cancel Download' : 'Remove Download…', onClick: () => remove(d.id) },
    ]
  }
  return (
    <FillPage header={
      <View>
        <PageTitle title="Downloads" subtitle={dl.list.length ? `${booksText(dl.doneCount)} · ${sizeText(total)}${dl.pending ? ` · ${dl.pending} waiting to sync` : ''}` : ''} />
        {dl.error ? <Text fontSize={12} color={t.red} layout={{ marginBottom: 8 }}>{dl.error}</Text> : null}
      </View>
    }>
      {dl.list.length === 0 ? (
        <Message text="Books you download play without a connection. Right-click a book and choose Download." />
      ) : (
        <View ref={page} layout={{ flex: 1 }}>
          <Table
            columns={DOWNLOAD_COLUMNS}
            rows={dl.list.map((d) => ({
              id: d.id,
              cells: [d.cover, d.title, d.author, status(d), inFlight(d) ? String(d.progress) : '-1', d.total ? sizeText(d.state === 'done' ? d.bytes : d.total) : ''],
            }))}
            selectedId={selected}
            rowHeight={30}
            alternatingRows
            accessibilityLabel="Downloads"
            layout={{ flex: 1 }}
            onSelect={setSelected}
            onActivate={(id) => { const d = dl.list.find((x) => x.id === id); if (d?.state === 'done') nav.actions.play(id) }}
            onContextMenu={(id, at) => DesktopMenu.showContextMenu(menuFor(id), at)}
          />
          <View layout={{ flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingVertical: 10, justifyContent: 'flex-end' }}>
            <Button title="Play" disabled={chosen?.state !== 'done'} onPress={() => chosen && nav.actions.play(chosen.id)} />
            {chosen?.state === 'failed' || chosen?.state === 'paused' ? <Button title={chosen.state === 'failed' ? 'Retry' : 'Resume'} onPress={() => void dl.resume(chosen.id)} /> : null}
            {chosen?.state === 'downloading' || chosen?.state === 'queued' ? <Button title="Pause" onPress={() => void dl.pause(chosen.id)} /> : null}
            <Button title="Show in Finder" disabled={chosen?.state !== 'done'} onPress={() => chosen && reveal(chosen.id)} />
            <Button title={chosen && inFlight(chosen) ? 'Cancel Download' : 'Remove Download…'} disabled={!chosen} onPress={() => chosen && remove(chosen.id)} />
          </View>
        </View>
      )}
    </FillPage>
  )
}
