// Browsing pieces (library.contract), on AppKit views from NookKit: covers in an NSCollectionView
// (a wrapping grid or a sideways shelf, with native selection, a Play button on hover, double-click
// or Return to open, and a right-click menu), books in an NSTableView for the list layout, and the
// page frames the screens share.
import { DesktopMenu, ProgressIndicator, type MenuItem } from 'nitro-ui-desktop'
import { ScrollView, ScrollViewContent, Text, View } from 'nitro-ui-renderer'
import { Grid, Table, type NookGridItem, type NookTableColumn } from 'app-nookkit'
import type { AuthorCard, Book, GroupCard } from '../data/types'
import { booksText, lengthText, percentText } from './format'
import { useTheme } from './theme'

export type BookActions = {
  open: (id: string) => void
  play: (id: string) => void
  menu: (book: Book) => MenuItem[]
}

const progressLabel = (p: number) => (p >= 1 ? 'Finished' : p > 0 ? percentText(p) : '')

export function bookItem(book: Book, caption?: string): NookGridItem {
  return {
    id: book.id,
    title: book.title,
    subtitle: book.author,
    caption,
    image: book.cover,
    progress: book.progress > 0 && book.progress < 1 ? book.progress : -1,
    progressText: progressLabel(book.progress),
    playable: true,
  }
}

/** Covers of books: a grid that fills the page, or a shelf when `horizontal`. */
export function BookGrid({ books, actions, horizontal = false, captions, label = 'Books', onNearEnd }: {
  books: Book[]; actions: BookActions; horizontal?: boolean; captions?: (b: Book) => string; label?: string; onNearEnd?: () => void
}) {
  const byId = new Map(books.map((b) => [b.id, b]))
  return (
    <Grid
      items={books.map((b) => bookItem(b, captions?.(b)))}
      horizontal={horizontal}
      accessibilityLabel={label}
      layout={horizontal ? undefined : { flex: 1 }}
      onActivate={actions.open}
      onPlay={actions.play}
      onNearEnd={onNearEnd}
      onContextMenu={(id, at) => { const b = byId.get(id); if (b) DesktopMenu.showContextMenu(actions.menu(b), at) }}
    />
  )
}

const BOOK_COLUMNS: NookTableColumn[] = [
  { id: 'cover', title: '', width: 28, minWidth: 28, kind: 'image' },
  { id: 'title', title: 'Title', width: 260, grows: true },
  { id: 'author', title: 'Author', width: 160, secondary: true },
  { id: 'series', title: 'Series', width: 160, secondary: true },
  { id: 'length', title: 'Length', width: 70, align: 'right', numeric: true, secondary: true },
  { id: 'progress', title: 'Progress', width: 64, kind: 'progress' },
  { id: 'percent', title: '', width: 60, numeric: true, secondary: true },
]

/** Books as a table: cover, title, author, series, length and progress. */
export function BookTable({ books, actions, scrollable = true, label = 'Books', onNearEnd }: { books: Book[]; actions: BookActions; scrollable?: boolean; label?: string; onNearEnd?: () => void }) {
  const byId = new Map(books.map((b) => [b.id, b]))
  return (
    <Table
      columns={BOOK_COLUMNS}
      rows={books.map((b) => ({
        id: b.id,
        cells: [b.cover, b.title, b.author, b.series, lengthText(b.duration), b.progress > 0 && b.progress < 1 ? String(b.progress) : '-1', progressLabel(b.progress)],
      }))}
      rowHeight={30}
      alternatingRows
      scrollable={scrollable}
      accessibilityLabel={label}
      layout={scrollable ? { flex: 1 } : undefined}
      onActivate={actions.open}
      onNearEnd={onNearEnd}
      onContextMenu={(id, at) => { const b = byId.get(id); if (b) DesktopMenu.showContextMenu(actions.menu(b), at) }}
    />
  )
}

/** Series, collections or playlists, each shown by its first cover. */
export function GroupGrid({ cards, onOpen, horizontal = false, label, onNearEnd }: { cards: GroupCard[]; onOpen: (id: string) => void; horizontal?: boolean; label: string; onNearEnd?: () => void }) {
  return (
    <Grid
      items={cards.map((c) => ({ id: c.id, title: c.name, subtitle: booksText(c.count), image: c.covers[0] ?? '', progress: -1 }))}
      itemWidth={140}
      horizontal={horizontal}
      accessibilityLabel={label}
      layout={horizontal ? undefined : { flex: 1 }}
      onActivate={onOpen}
      onNearEnd={onNearEnd}
    />
  )
}

/** Authors, each by their photo in a circle. */
export function AuthorGrid({ authors, onOpen, horizontal = false }: { authors: AuthorCard[]; onOpen: (id: string) => void; horizontal?: boolean }) {
  return (
    <Grid
      items={authors.map((a) => ({ id: a.id, title: a.name, subtitle: a.count ? booksText(a.count) : '', image: a.image, progress: -1, shape: 'circle' }))}
      itemWidth={112}
      horizontal={horizontal}
      accessibilityLabel="Authors"
      layout={horizontal ? undefined : { flex: 1 }}
      onActivate={onOpen}
    />
  )
}

/** A titled sideways shelf. */
export function Shelf({ title, children }: { title: string; children: React.ReactNode }) {
  const t = useTheme()
  return (
    <View layout={{ gap: 8 }}>
      <Text fontSize={17} fontWeight="bold" color={t.label}>{title}</Text>
      {children}
    </View>
  )
}

/** A page's title and its one line of facts, with optional controls at its trailing edge. */
export function PageTitle({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginBottom: 16 }}>
      <View layout={{ flex: 1, gap: 2 }}>
        <Text fontSize={22} fontWeight="bold" color={t.label}>{title}</Text>
        {subtitle ? <Text fontSize={12} color={t.secondary}>{subtitle}</Text> : null}
      </View>
      {children}
    </View>
  )
}

export function Message({ text }: { text: string }) {
  const t = useTheme()
  return <View layout={{ paddingVertical: 40, alignItems: 'center' }}><Text fontSize={13} color={t.secondary}>{text}</Text></View>
}

/** A page that scrolls as a whole (Listen Now, a book's page). */
export function Page({ children }: { children: React.ReactNode }) {
  const t = useTheme()
  return (
    <View layout={{ flex: 1 }} style={{ background: t.content }}>
      <ScrollView>
        <ScrollViewContent layout={{ paddingHorizontal: 28, paddingTop: 20, paddingBottom: 32, gap: 0 }}>{children}</ScrollViewContent>
      </ScrollView>
    </View>
  )
}

/** A page with a fixed header over one view that scrolls itself: a grid or a table. */
export function FillPage({ header, children, loadingMore = false }: { header: React.ReactNode; children: React.ReactNode; loadingMore?: boolean }) {
  const t = useTheme()
  return (
    <View layout={{ flex: 1 }} style={{ background: t.content }}>
      <View layout={{ paddingHorizontal: 28, paddingTop: 20 }}>{header}</View>
      <View layout={{ flex: 1 }}>{children}</View>
      {loadingMore ? <LoadingMore /> : null}
    </View>
  )
}

/** The small spinner under a grid or list while its next page loads. */
export function LoadingMore() {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 32 }}>
      <ProgressIndicator variant="spinner" indeterminate size="small" accessibilityLabel="Loading more" />
      <Text fontSize={11} color={t.secondary}>Loading more…</Text>
    </View>
  )
}
