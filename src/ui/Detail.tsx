// A book's page (detail.contract): cover and facts, Play or Continue, Download and Mark as
// Finished as push buttons, About, Information, the chapters as a table (double-click or Return
// plays one), and more in the series and by the author as shelves.
import { useState } from 'react'
import { Button, DesktopMenu, ProgressIndicator } from 'nitro-ui-desktop'
import { Text, View } from 'nitro-ui-renderer'
import { Table } from 'app-nookkit'
import { paragraphs } from '../data/text'
import { abs } from '../platform'
import { Cover } from './Cover'
import { clock, leftText, lengthText, percentText, sizeText } from './format'
import { useResource } from './hooks'
import { BookGrid, Message, Page, Shelf } from './Library'
import type { Nav } from './Main'
import { usePlayer } from './player'
import { useDownloads } from './downloads'
import { useTheme, type Theme } from './theme'

function Fact({ t, label, value }: { t: Theme; label: string; value: string }) {
  if (!value) return null
  return (
    <View layout={{ width: 170, gap: 2, marginBottom: 12 }}>
      <Text fontSize={11} color={t.secondary}>{label}</Text>
      <Text fontSize={13} color={t.label} numberOfLines={1}>{value}</Text>
    </View>
  )
}

function Section({ t, title, trailing, children }: { t: Theme; title: string; trailing?: string; children: React.ReactNode }) {
  return (
    <View layout={{ gap: 8, marginBottom: 24 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text fontSize={17} fontWeight="bold" color={t.label}>{title}</Text>
        {trailing ? <Text fontSize={11} color={t.secondary}>{trailing}</Text> : null}
      </View>
      {children}
    </View>
  )
}

/**
 * Download, in the same spot as it moves through its states: a push button to start; while it
 * downloads, a circular determinate progress indicator with the percentage and size, and
 * borderless Pause and Cancel buttons (as Safari's and the App Store's downloads); Resume when
 * paused; "Queued" behind another book; then Remove Download once it is on disk.
 */
function DownloadControl({ id, title }: { id: string; title: string }) {
  const t = useTheme()
  const dl = useDownloads()
  const d = dl.byId[id]
  if (!d) return <Button title="Download" symbolName="arrow.down.circle" accessibilityLabel={`Download ${title}`} onPress={() => void dl.start(id)} />
  if (d.state === 'done') return <Button title="Remove Download" symbolName="trash" onPress={() => void dl.remove(id)} />
  if (d.state === 'failed') return <Button title="Retry Download" symbolName="arrow.clockwise" tooltip={d.error} onPress={() => void dl.resume(id)} />
  const paused = d.state === 'paused', queued = d.state === 'queued'
  const pct = percentText(d.progress)
  const status = queued ? (d.received ? `Queued · ${pct}` : 'Queued') : paused ? `Paused · ${pct}` : `${pct} · ${d.total ? `${sizeText(d.received)} of ${sizeText(d.total)}` : `${d.tracksDone} of ${d.tracksTotal} files`}`
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 4 }}>
      {queued && !d.received
        ? <ProgressIndicator variant="spinner" indeterminate size="small" accessibilityLabel={`${title} is queued`} />
        : <ProgressIndicator variant="spinner" value={d.progress} max={1} size="small" accessibilityLabel={`Download progress, ${pct}`} />}
      <Text fontSize={11} color={t.secondary} numberOfLines={1}>{status}</Text>
      {paused
        ? <Button variant="borderless" symbolName="play.circle.fill" size="small" tooltip="Resume Download" accessibilityLabel="Resume Download" onPress={() => void dl.resume(id)} />
        : <Button variant="borderless" symbolName="pause.circle.fill" size="small" tooltip="Pause Download" accessibilityLabel="Pause Download" onPress={() => void dl.pause(id)} />}
      <Button variant="borderless" symbolName="xmark.circle.fill" size="small" tooltip="Cancel Download" accessibilityLabel="Cancel Download" onPress={() => void dl.remove(id)} />
    </View>
  )
}

const CHAPTER_COLUMNS = [
  { id: 'n', title: '#', width: 32, align: 'right', numeric: true, secondary: true },
  { id: 'title', title: 'Chapter', width: 300, grows: true },
  { id: 'start', title: 'Starts', width: 80, align: 'right', numeric: true, secondary: true },
  { id: 'length', title: 'Length', width: 80, align: 'right', numeric: true, secondary: true },
]

export function DetailScreen({ id, nav }: { id: string; nav: Nav }) {
  const t = useTheme()
  const player = usePlayer()
  const dl = useDownloads()
  const r = useResource(() => abs.itemDetail(nav.server, id), [nav.server, id])
  const [about, setAbout] = useState(false)
  const d = r.data
  if (!d) return <Page><Message text={r.error || 'Loading…'} /></Page>

  const playingThis = player.session?.itemId === d.id
  const progress = playingThis && d.duration ? player.position / d.duration : d.progress
  const paras = paragraphs(d.description)
  const facts = [d.genres.join(', '), d.publishedYear, lengthText(d.duration)].filter(Boolean).join(' · ')
  const playLabel = playingThis ? (player.playing ? 'Pause' : 'Resume') : progress > 0 && progress < 1 ? 'Continue' : progress >= 1 ? 'Play Again' : 'Play'
  const current = playingThis ? d.chapters.find((c) => player.position >= c.start && player.position < c.end)?.id : undefined
  const playChapter = (cid: string) => {
    const c = d.chapters.find((x) => String(x.id) === cid)
    if (!c) return
    if (playingThis) player.seek(c.start)
    else void player.play(d.id, c.start)
  }

  return (
    <Page>
      <View layout={{ flexDirection: 'row', gap: 28, marginBottom: 28 }}>
        <Cover src={d.cover} size={200} radius={8} title={d.title} />
        <View layout={{ flex: 1, gap: 3, justifyContent: 'center', alignItems: 'flex-start' }}>
          {d.seriesName ? <Text fontSize={11} fontWeight="semibold" color={t.secondary}>{d.seriesSequence ? `Book ${d.seriesSequence} of ${d.seriesName}` : d.seriesName}</Text> : null}
          <Text fontSize={22} fontWeight="bold" color={t.label}>{d.title}</Text>
          {d.subtitle ? <Text fontSize={13} color={t.secondary}>{d.subtitle}</Text> : null}
          <Button title={d.author} variant="inline" tooltip={`Show ${d.author}`} accessibilityLabel={`Show ${d.author}`}
            onPress={() => { if (d.authorId) nav.push({ kind: 'author', id: d.authorId }) }} />
          {d.narrator ? <Text fontSize={12} color={t.secondary}>Narrated by {d.narrator}</Text> : null}
          <Text fontSize={11} color={t.secondary}>{facts}</Text>
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
            <ProgressIndicator value={Math.min(1, progress)} max={1} size="small" accessibilityLabel="Progress" layout={{ width: 120 }} />
            <Text fontSize={11} color={t.secondary}>{progress >= 1 ? 'Finished' : progress > 0 ? leftText(d.duration, progress) : lengthText(d.duration)}</Text>
          </View>
          <View layout={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <Button title={player.loading === d.id ? 'Starting…' : playLabel} symbolName={playingThis && player.playing ? 'pause.fill' : 'play.fill'} variant="default" accessibilityLabel={playLabel}
              onPress={() => { if (playingThis) player.toggle(); else void player.play(d.id, progress >= 1 ? 0 : undefined) }} />
            <DownloadControl id={d.id} title={d.title} />
            {playingThis ? <Button title="Now Playing" symbolName="waveform" onPress={() => nav.push({ kind: 'player' })} /> : null}
            <Button title={progress >= 1 ? 'Mark as Not Finished' : 'Mark as Finished'} symbolName="checkmark.circle" onPress={() => void abs.markFinished(d.id, progress < 1).then(r.reload)} />
          </View>
        </View>
      </View>

      {paras.length ? (
        <Section t={t} title="About">
          <View layout={{ gap: 6, maxWidth: 640, alignItems: 'flex-start' }}>
            {(about ? paras : paras.slice(0, 1)).map((p, i) => <Text key={i} fontSize={13} color={t.label} numberOfLines={about ? 0 : 4}>{p}</Text>)}
            {paras.length > 1 || paras[0]!.length > 360 ? <Button title={about ? 'Less' : 'More'} variant="inline" size="small" onPress={() => setAbout((a) => !a)} /> : null}
          </View>
        </Section>
      ) : null}

      <Section t={t} title="Information">
        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 }}>
          <Fact t={t} label="Genre" value={d.genres.join(', ')} />
          <Fact t={t} label="Length" value={lengthText(d.duration)} />
          <Fact t={t} label="Chapters" value={d.chapters.length ? String(d.chapters.length) : ''} />
          <Fact t={t} label="Published" value={d.publishedYear} />
          <Fact t={t} label="Publisher" value={d.publisher} />
          <Fact t={t} label="Language" value={d.language} />
          <Fact t={t} label="Narrator" value={d.narrator} />
          <Fact t={t} label="ISBN" value={d.isbn} />
          <Fact t={t} label="ASIN" value={d.asin} />
          <Fact t={t} label="Size" value={d.size ? sizeText(d.size) : ''} />
        </View>
      </Section>

      {d.chapters.length ? (
        <Section t={t} title="Chapters" trailing={`${d.chapters.length} chapters · double-click to play`}>
          <Table
            columns={CHAPTER_COLUMNS}
            rows={d.chapters.map((c, i) => ({ id: String(c.id), cells: [String(i + 1), c.title, clock(c.start), clock(c.end - c.start)], bold: c.id === current }))}
            selectedId={current !== undefined ? String(current) : undefined}
            scrollable={false}
            rowHeight={24}
            accessibilityLabel="Chapters"
            onActivate={playChapter}
            onContextMenu={(cid, at) => DesktopMenu.showContextMenu([{ id: 'play', label: 'Play from Here', onClick: () => playChapter(cid) }], at)}
          />
        </Section>
      ) : null}

      {d.moreInSeries.length ? (
        <View layout={{ marginBottom: 24 }}>
          <Shelf title={`More in ${d.seriesName}`}><BookGrid horizontal books={d.moreInSeries} actions={nav.actions} label={`More in ${d.seriesName}`} /></Shelf>
        </View>
      ) : null}
      {d.moreByAuthor.length ? (
        <Shelf title={`More by ${d.author}`}><BookGrid horizontal books={d.moreByAuthor} actions={nav.actions} label={`More by ${d.author}`} /></Shelf>
      ) : null}
    </Page>
  )
}
