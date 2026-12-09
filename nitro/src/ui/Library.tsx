// Browsing pieces (library.contract): the cover grid and list, shelves, and the series, author and
// collection cards. Covers come straight from the server; hover shows a Play button, and a
// right-click opens the book's menu.
import { useRef } from 'react'
import { DesktopMenu, type MenuItem } from 'nitro-ui-desktop'
import { Image, ScrollView, ScrollViewContent, Text, View, type ViewRef } from 'nitro-ui-renderer'
import type { AuthorCard, Book, GroupCard } from '../data/types'
import { Cover, imageFor, Icon } from './Cover'
import { booksText, lengthText, progressText } from './format'
import { useHover, useTap } from './hooks'
import { useTheme, type Theme } from './theme'

export type BookActions = {
  open: (id: string) => void
  play: (id: string) => void
  menu: (book: Book) => MenuItem[]
}

function ProgressLine({ t, progress }: { t: Theme; progress: number }) {
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 14 }}>
      {progress > 0 && progress < 1 ? (
        <View layout={{ width: 40, height: 4 }} style={{ background: t.track, cornerRadius: 2 }}>
          <View layout={{ width: Math.max(4, 40 * progress), height: 4 }} style={{ background: t.secondary, cornerRadius: 2 }} />
        </View>
      ) : null}
      <Text fontSize={11} color={t.secondary}>{progressText(progress)}</Text>
    </View>
  )
}

/** A Play button on glass, shown on a cover under the pointer. */
function PlayBadge({ onPlay }: { onPlay: () => void }) {
  const tap = useTap(onPlay)
  return (
    <View
      gestureRecognizers={tap}
      layout={{ position: 'absolute', left: 8, bottom: 8, width: 36, height: 22, alignItems: 'center', justifyContent: 'center' }}
      style={{ background: '#ffffffcc', cornerRadius: 6 }}
    >
      <Icon name="play.fill" size={12} color="#000000cc" />
    </View>
  )
}

export function BookCard({ book, size = 128, actions }: { book: Book; size?: number; actions: BookActions }) {
  const t = useTheme()
  const ref = useRef<ViewRef | null>(null)
  const hovered = useHover(ref, {
    tooltip: `${book.title} — ${book.author}`,
    onSecondaryClick: (e) => { if (ref.current) DesktopMenu.showContextMenu(actions.menu(book), { x: e.x, y: e.y, view: ref.current }) },
  })
  const open = useTap(() => actions.open(book.id))
  return (
    <View ref={ref} layout={{ width: size, gap: 2 }} gestureRecognizers={open}>
      <View layout={{ width: size, height: size, marginBottom: 8 }} style={{ scale: hovered ? 1.03 : 1 }}>
        <Cover src={book.cover} size={size} title={book.title} />
        {hovered ? <PlayBadge onPlay={() => actions.play(book.id)} /> : null}
      </View>
      <Text fontSize={13} fontWeight="semibold" color={t.label} numberOfLines={1}>{book.title}</Text>
      <Text fontSize={11} color={t.secondary} numberOfLines={1}>{book.author}</Text>
      <ProgressLine t={t} progress={book.progress} />
    </View>
  )
}

export function BookGrid({ books, actions }: { books: Book[]; actions: BookActions }) {
  return (
    <View layout={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 24, rowGap: 22 }}>
      {books.map((b) => <BookCard key={b.id} book={b} actions={actions} />)}
    </View>
  )
}

function BookRow({ book, actions, index }: { book: Book; actions: BookActions; index: number }) {
  const t = useTheme()
  const ref = useRef<ViewRef | null>(null)
  const hovered = useHover(ref, {
    onSecondaryClick: (e) => { if (ref.current) DesktopMenu.showContextMenu(actions.menu(book), { x: e.x, y: e.y, view: ref.current }) },
  })
  const open = useTap(() => actions.open(book.id))
  return (
    <View
      ref={ref}
      gestureRecognizers={open}
      layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, paddingHorizontal: 8 }}
      style={{ background: hovered ? t.fill : index % 2 ? t.fill : 'transparent', cornerRadius: 6 }}
    >
      <Cover src={book.cover} size={40} radius={4} shadow={false} title={book.title} />
      <View layout={{ flex: 1, gap: 2 }}>
        <Text fontSize={13} fontWeight="semibold" color={t.label} numberOfLines={1}>{book.title}</Text>
        <Text fontSize={11} color={t.secondary} numberOfLines={1}>{book.author}</Text>
      </View>
      <Text fontSize={12} color={t.secondary} layout={{ width: 160 }} numberOfLines={1}>{book.series}</Text>
      <Text fontSize={12} color={t.secondary} layout={{ width: 70 }} textAlign="end">{lengthText(book.duration)}</Text>
      <View layout={{ width: 120, alignItems: 'flex-end' }}><ProgressLine t={t} progress={book.progress} /></View>
    </View>
  )
}

export function BookList({ books, actions }: { books: Book[]; actions: BookActions }) {
  return <View layout={{ gap: 0 }}>{books.map((b, i) => <BookRow key={b.id} book={b} index={i} actions={actions} />)}</View>
}

/** A horizontal shelf of cards that scrolls sideways. */
export function Shelf({ title, width, children }: { title: string; width: number; children: React.ReactNode }) {
  const t = useTheme()
  return (
    <View layout={{ gap: 10 }}>
      <Text fontSize={20} fontWeight="bold" color={t.label}>{title}</Text>
      <ScrollView layout={{ flex: 0, height: 210 }} showsVerticalScrollIndicator={false}>
        <ScrollViewContent layout={{ flexDirection: 'row', flexShrink: 0, width, gap: 20, paddingBottom: 8 }}>
          {children}
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}

/** Up to three covers fanned, for a series, collection or playlist. */
export function GroupCardView({ card, onOpen, subtitle }: { card: GroupCard; onOpen: (id: string) => void; subtitle?: string }) {
  const t = useTheme()
  const ref = useRef<ViewRef | null>(null)
  const hovered = useHover(ref)
  const tap = useTap(() => onOpen(card.id))
  const covers = card.covers.slice(0, 3)
  return (
    <View ref={ref} gestureRecognizers={tap} layout={{ width: 150, gap: 2 }}>
      <View layout={{ width: 150, height: 128, marginBottom: 8 }} style={{ scale: hovered ? 1.03 : 1 }}>
        {covers.length === 0 ? <Cover src="" size={128} title={card.name} /> : null}
        {covers.map((c, i) => (
          <View key={c} layout={{ position: 'absolute', left: i * 11, top: 0 }}>
            <Cover src={c} size={128 - (covers.length - 1 - i) * 0} radius={6} />
          </View>
        )).reverse()}
      </View>
      <Text fontSize={13} fontWeight="semibold" color={t.label} numberOfLines={1}>{card.name}</Text>
      <Text fontSize={11} color={t.secondary}>{subtitle ?? booksText(card.count)}</Text>
    </View>
  )
}

export function AuthorCardView({ author, onOpen }: { author: AuthorCard; onOpen: (id: string) => void }) {
  const t = useTheme()
  const ref = useRef<ViewRef | null>(null)
  const hovered = useHover(ref)
  const tap = useTap(() => onOpen(author.id))
  const initials = author.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('')
  return (
    <View ref={ref} gestureRecognizers={tap} layout={{ width: 128, gap: 2, alignItems: 'center' }}>
      <View layout={{ width: 112, height: 112, marginBottom: 8, alignItems: 'center', justifyContent: 'center' }} style={{ cornerRadius: 56, background: t.fillStrong, scale: hovered ? 1.03 : 1 }}>
        {author.image
          ? <Image image={imageFor(author.image)} resizeMode="cover" layout={{ width: 112, height: 112 }} style={{ cornerRadius: 56 }} />
          : <Text fontSize={34} fontWeight="semibold" color={t.secondary}>{initials}</Text>}
      </View>
      <Text fontSize={13} fontWeight="semibold" color={t.label} numberOfLines={1} textAlign="center">{author.name}</Text>
      <Text fontSize={11} color={t.secondary}>{booksText(author.count)}</Text>
    </View>
  )
}

export function Grid({ children }: { children: React.ReactNode }) {
  return <View layout={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 24, rowGap: 22 }}>{children}</View>
}

/** A page's large title and its one line of facts, as the library screens open. */
export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  const t = useTheme()
  return (
    <View layout={{ gap: 2, marginBottom: 20 }}>
      <Text fontSize={28} fontWeight="bold" color={t.label}>{title}</Text>
      {subtitle ? <Text fontSize={13} color={t.secondary}>{subtitle}</Text> : null}
    </View>
  )
}

export function Message({ text }: { text: string }) {
  const t = useTheme()
  return <View layout={{ paddingVertical: 40, alignItems: 'center' }}><Text fontSize={14} color={t.secondary}>{text}</Text></View>
}

/** A scrolling page with the library screens' margins. */
export function Page({ children }: { children: React.ReactNode }) {
  const t = useTheme()
  return (
    <View layout={{ flex: 1 }} style={{ background: t.canvas }}>
      <ScrollView>
        <ScrollViewContent layout={{ paddingHorizontal: 32, paddingTop: 24, paddingBottom: 40, gap: 0 }}>{children}</ScrollViewContent>
      </ScrollView>
    </View>
  )
}
