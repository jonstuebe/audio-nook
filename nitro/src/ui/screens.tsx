// The pages the sidebar chooses and the group pages a card pushes (app.contract's tab and route
// bodies): Listen Now's shelves, a library's books, series, authors and collections, search,
// downloads, playlists, and an author's, series' or collection's books.
import { useState } from 'react'
import { Button } from 'nitro-ui-desktop'
import { Image, Text, View } from 'nitro-ui-renderer'
import type { Book, Home } from '../data/types'
import { paragraphs } from '../data/text'
import { abs } from '../platform'
import { Cover, imageFor } from './Cover'
import { booksText, lengthText, percentText, sizeText } from './format'
import { useResource, useTap, type Resource } from './hooks'
import { AuthorCardView, BookCard, BookGrid, BookList, Grid, GroupCardView, Message, Page, PageTitle, Shelf } from './Library'
import type { Nav } from './Main'
import { FILTERS } from './Main'
import { useDownloads } from './downloads'
import { useTheme } from './theme'

const PAGE = 24
const shelfWidth = (n: number, w: number) => Math.max(0, n * (w + 20) - 20)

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
            <View layout={{ gap: 28 }}>
              {h.shelves.map((sh) =>
                sh.kind === 'book' ? (
                  <Shelf key={sh.id} title={sh.label} width={shelfWidth(sh.books.length, 128)}>
                    {sh.books.map((b) => <BookCard key={b.id} book={b} actions={nav.actions} />)}
                  </Shelf>
                ) : sh.kind === 'series' ? (
                  <Shelf key={sh.id} title={sh.label} width={shelfWidth(sh.series.length, 150)}>
                    {sh.series.map((s) => <GroupCardView key={s.id} card={s} onOpen={(id) => nav.push({ kind: 'series', id })} />)}
                  </Shelf>
                ) : (
                  <Shelf key={sh.id} title={sh.label} width={shelfWidth(sh.authors.length, 128)}>
                    {sh.authors.map((a) => <AuthorCardView key={a.id} author={a} onOpen={(id) => nav.push({ kind: 'author', id })} />)}
                  </Shelf>
                ),
              )}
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
  const [pages, setPages] = useState(1)
  const page = useResource(() => abs.libraryItems(nav.server, nav.libraryId, sort, filter, pages * PAGE), [nav.server, nav.libraryId, sort, filter, pages])
  const filterLabel = FILTERS.find((f) => f.id === filter)?.label ?? ''
  const d = page.data
  return (
    <Page>
      <PageTitle title={title} subtitle={d ? (filter === 'all' ? booksText(d.total) : `${booksText(d.total)} · ${filterLabel}`) : ''} />
      <Loading r={page}>
        {(p) =>
          p.books.length === 0 ? (
            filter !== 'all' ? (
              <View layout={{ alignItems: 'center', gap: 10, paddingVertical: 40 }}>
                <Message text={`No ${filterLabel} Books`} />
                <Button title="Show All Books" onPress={onClearFilter} />
              </View>
            ) : <Message text="This library is empty." />
          ) : (
            <View layout={{ gap: 20 }}>
              {layout === 'grid' ? <BookGrid books={p.books} actions={nav.actions} /> : <BookList books={p.books} actions={nav.actions} />}
              {p.books.length < p.total ? (
                <View layout={{ alignItems: 'center' }}>
                  <Button title={page.loading ? 'Loading…' : 'Show More'} disabled={page.loading} onPress={() => setPages((n) => n + 1)} />
                </View>
              ) : null}
            </View>
          )
        }
      </Loading>
    </Page>
  )
}

export function SeriesListScreen({ nav, title }: { nav: Nav; title: string }) {
  const r = useResource(() => abs.seriesList(nav.server, nav.libraryId), [nav.server, nav.libraryId])
  return (
    <Page>
      <PageTitle title="Series" subtitle={r.data ? `${r.data.length} series in ${title}` : ''} />
      <Loading r={r}>{(list) => list.length ? <Grid>{list.map((s) => <GroupCardView key={s.id} card={s} onOpen={(id) => nav.push({ kind: 'series', id })} />)}</Grid> : <Message text="No series in this library." />}</Loading>
    </Page>
  )
}

export function AuthorsScreen({ nav, title }: { nav: Nav; title: string }) {
  const r = useResource(() => abs.authors(nav.server, nav.libraryId), [nav.server, nav.libraryId])
  return (
    <Page>
      <PageTitle title="Authors" subtitle={r.data ? `${r.data.length} authors in ${title}` : ''} />
      <Loading r={r}>{(list) => list.length ? <Grid>{list.map((a) => <AuthorCardView key={a.id} author={a} onOpen={(id) => nav.push({ kind: 'author', id })} />)}</Grid> : <Message text="No authors in this library." />}</Loading>
    </Page>
  )
}

export function CollectionsScreen({ nav, title }: { nav: Nav; title: string }) {
  const r = useResource(() => abs.collections(nav.server, nav.libraryId), [nav.server, nav.libraryId])
  return (
    <Page>
      <PageTitle title="Collections" subtitle={r.data ? `${r.data.length} collections in ${title}` : ''} />
      <Loading r={r}>{(list) => list.length ? <Grid>{list.map((c) => <GroupCardView key={c.id} card={c} onOpen={(id) => nav.push({ kind: 'collection', id })} />)}</Grid> : <Message text="No collections in this library." />}</Loading>
    </Page>
  )
}

/** The header an author, series, collection or playlist page opens with. */
function GroupHeader({ title, kind, facts, description, image, covers }: { title: string; kind: string; facts: string; description?: string; image?: string; covers?: string[] }) {
  const t = useTheme()
  const [open, setOpen] = useState(false)
  const paras = description ? paragraphs(description) : []
  const more = useTap(() => setOpen((o) => !o))
  return (
    <View layout={{ flexDirection: 'row', gap: 24, marginBottom: 28, alignItems: 'flex-start' }}>
      {image !== undefined ? (
        <View layout={{ width: 140, height: 140, alignItems: 'center', justifyContent: 'center' }} style={{ cornerRadius: 70, background: t.fillStrong }}>
          {image ? <Image image={imageFor(image)} resizeMode="cover" layout={{ width: 140, height: 140 }} style={{ cornerRadius: 70 }} /> : <Text fontSize={44} fontWeight="semibold" color={t.secondary}>{title.split(/\s+/).slice(0, 2).map((w) => w[0]).join('')}</Text>}
        </View>
      ) : covers && covers.length ? (
        <Cover src={covers[0]} size={140} />
      ) : null}
      <View layout={{ flex: 1, gap: 4 }}>
        <Text fontSize={11} fontWeight="semibold" color={t.secondary}>{kind.toUpperCase()}</Text>
        <Text fontSize={28} fontWeight="bold" color={t.label}>{title}</Text>
        <Text fontSize={13} color={t.secondary}>{facts}</Text>
        {paras.length ? (
          <View layout={{ gap: 6, marginTop: 8, maxWidth: 620 }}>
            {(open ? paras : paras.slice(0, 1)).map((p, i) => <Text key={i} fontSize={13} color={t.label} numberOfLines={open ? 0 : 3}>{p}</Text>)}
            <View gestureRecognizers={more}><Text fontSize={13} fontWeight="semibold" color={t.accent}>{open ? 'Less' : 'More'}</Text></View>
          </View>
        ) : null}
      </View>
    </View>
  )
}

export function AuthorScreen({ id, nav }: { id: string; nav: Nav }) {
  const t = useTheme()
  const r = useResource(() => abs.author(nav.server, id), [nav.server, id])
  return (
    <Page>
      <Loading r={r}>
        {(a) => (
          <View>
            <GroupHeader title={a.name} kind="Author" facts={groupFacts(a.books)} description={a.description} image={a.image} />
            {a.series.length ? (
              <View layout={{ gap: 12, marginBottom: 28 }}>
                <Text fontSize={20} fontWeight="bold" color={t.label}>Series</Text>
                <Grid>{a.series.map((s) => <GroupCardView key={s.id} card={s} onOpen={(sid) => nav.push({ kind: 'series', id: sid })} />)}</Grid>
              </View>
            ) : null}
            <BookGrid books={a.books} actions={nav.actions} />
          </View>
        )}
      </Loading>
    </Page>
  )
}

export function SeriesScreen({ id, nav }: { id: string; nav: Nav }) {
  const t = useTheme()
  const r = useResource(() => abs.series(nav.server, nav.libraryId, id), [nav.server, nav.libraryId, id])
  return (
    <Page>
      <Loading r={r}>
        {(s) => (
          <View>
            <GroupHeader title={s.name} kind="Series" facts={groupFacts(s.entries.map((e) => e.book))} covers={s.entries.map((e) => e.book.cover)} />
            <Grid>
              {s.entries.map((e) => (
                <View key={e.book.id} layout={{ gap: 4 }}>
                  <Text fontSize={11} fontWeight="semibold" color={t.secondary}>{e.sequence ? `BOOK ${e.sequence}` : ' '}</Text>
                  <BookCard book={e.book} actions={nav.actions} />
                </View>
              ))}
            </Grid>
          </View>
        )}
      </Loading>
    </Page>
  )
}

export function CollectionScreen({ id, nav }: { id: string; nav: Nav }) {
  const r = useResource(() => abs.collection(nav.server, id), [nav.server, id])
  return (
    <Page>
      <Loading r={r}>
        {(c) => (
          <View>
            <GroupHeader title={c.name} kind="Collection" facts={groupFacts(c.books)} description={c.description} covers={c.books.map((b) => b.cover)} />
            <BookList books={c.books} actions={nav.actions} />
          </View>
        )}
      </Loading>
    </Page>
  )
}

export function PlaylistScreen({ id, nav }: { id: string; nav: Nav }) {
  const r = useResource(() => abs.playlist(nav.server, id), [nav.server, id])
  return (
    <Page>
      <Loading r={r}>
        {(c) => (
          <View>
            <GroupHeader title={c.name} kind="Playlist" facts={groupFacts(c.books)} description={c.description} covers={c.books.map((b) => b.cover)} />
            {c.books.length ? <BookList books={c.books} actions={nav.actions} /> : <Message text="This playlist is empty." />}
          </View>
        )}
      </Loading>
    </Page>
  )
}

export function SearchScreen({ query, nav }: { query: string; nav: Nav }) {
  const t = useTheme()
  const q = query.trim()
  const r = useResource(() => (q ? abs.search(nav.server, nav.libraryId, q) : Promise.resolve(null)), [nav.server, nav.libraryId, q])
  return (
    <Page>
      <PageTitle title="Search" subtitle={q ? `Results for “${q}”` : 'Type in the sidebar’s search field.'} />
      {q ? (
        <Loading r={r}>
          {(res) =>
            !res || (res.books.length === 0 && res.authors.length === 0) ? (
              <Message text={`No results for “${q}”.`} />
            ) : (
              <View layout={{ gap: 24 }}>
                {res.authors.length ? (
                  <View layout={{ gap: 8 }}>
                    <Text fontSize={20} fontWeight="bold" color={t.label}>Authors</Text>
                    <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {res.authors.map((a) => <AuthorChip key={a.id} name={a.name} onOpen={() => nav.push({ kind: 'author', id: a.id })} />)}
                    </View>
                  </View>
                ) : null}
                {res.books.length ? (
                  <View layout={{ gap: 12 }}>
                    <Text fontSize={20} fontWeight="bold" color={t.label}>Books</Text>
                    <BookGrid books={res.books} actions={nav.actions} />
                  </View>
                ) : null}
              </View>
            )
          }
        </Loading>
      ) : null}
    </Page>
  )
}

function AuthorChip({ name, onOpen }: { name: string; onOpen: () => void }) {
  const t = useTheme()
  const tap = useTap(onOpen)
  return (
    <View gestureRecognizers={tap} layout={{ paddingHorizontal: 12, paddingVertical: 6 }} style={{ background: t.fill, cornerRadius: 14 }}>
      <Text fontSize={13} color={t.label}>{name}</Text>
    </View>
  )
}

export function DownloadsScreen({ nav }: { nav: Nav }) {
  const t = useTheme()
  const dl = useDownloads()
  const total = dl.list.filter((d) => d.state === 'done').reduce((s, d) => s + d.bytes, 0)
  return (
    <Page>
      <PageTitle title="Downloads" subtitle={dl.list.length ? `${booksText(dl.doneCount)} · ${sizeText(total)}${dl.pending ? ` · ${dl.pending} waiting to sync` : ''}` : ''} />
      {dl.error ? <Text fontSize={12} color={t.red}>{dl.error}</Text> : null}
      {dl.list.length === 0 ? (
        <Message text="Books you download play without a connection. Right-click a book and choose Download." />
      ) : (
        <View layout={{ gap: 0 }}>
          {dl.list.map((d, i) => (
            <View key={d.id} layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 8 }} style={{ background: i % 2 ? t.fill : 'transparent', cornerRadius: 6 }}>
              <Cover src={d.cover} size={44} radius={4} shadow={false} title={d.title} />
              <View layout={{ flex: 1, gap: 2 }}>
                <Text fontSize={13} fontWeight="semibold" color={t.label} numberOfLines={1}>{d.title}</Text>
                <Text fontSize={11} color={t.secondary} numberOfLines={1}>{d.author}</Text>
              </View>
              <Text fontSize={12} color={d.state === 'failed' ? t.red : t.secondary} layout={{ width: 200 }} textAlign="end" numberOfLines={1}>
                {d.state === 'downloading' ? `Downloading… ${percentText(d.progress)} (${d.tracksDone}/${d.tracksTotal})` : d.state === 'failed' ? d.error || 'Failed' : `${sizeText(d.bytes)} · ${percentText(d.listened)} listened`}
              </Text>
              {d.state === 'done' ? <Button title="Play" onPress={() => nav.actions.play(d.id)} /> : null}
              {d.state === 'failed' ? <Button title="Retry" onPress={() => void dl.start(d.id)} /> : null}
              <Button title={d.state === 'downloading' ? 'Cancel' : 'Remove'} onPress={() => void dl.remove(d.id)} />
            </View>
          ))}
        </View>
      )}
    </Page>
  )
}
