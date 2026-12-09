// A book's page (detail.contract): cover and facts over a wash of the cover's colour, Play or
// Continue, Download, About, Information, Chapters (each plays from its start), and more in the
// series and by the author.
import { useState } from 'react'
import { Button } from 'nitro-ui-desktop'
import { Text, View } from 'nitro-ui-renderer'
import { paragraphs } from '../data/text'
import { abs } from '../platform'
import { Cover } from './Cover'
import { clock, leftText, lengthText, percentText, sizeText } from './format'
import { useResource, useTap } from './hooks'
import { BookCard, Message, Page, Shelf } from './Library'
import type { Nav } from './Main'
import { usePlayer } from './player'
import { useDownloads } from './downloads'
import { useTheme, type Theme } from './theme'

function Fact({ t, label, value }: { t: Theme; label: string; value: string }) {
  if (!value) return null
  return (
    <View layout={{ width: 170, gap: 2, marginBottom: 14 }}>
      <Text fontSize={10} fontWeight="semibold" color={t.secondary}>{label.toUpperCase()}</Text>
      <Text fontSize={13} color={t.label} numberOfLines={1}>{value}</Text>
    </View>
  )
}

function Link({ text, color, onPress }: { text: string; color: string; onPress: () => void }) {
  const tap = useTap(onPress)
  return <View gestureRecognizers={tap}><Text fontSize={17} color={color}>{text}</Text></View>
}

function ChapterRow({ t, n, title, start, end, current, onPlay }: { t: Theme; n: number; title: string; start: number; end: number; current: boolean; onPlay: () => void }) {
  const tap = useTap(onPlay, 2)
  return (
    <View gestureRecognizers={tap} layout={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, paddingHorizontal: 8, gap: 16 }} style={{ background: current ? t.fill : 'transparent' }}>
      <Text fontSize={13} color={t.secondary} layout={{ width: 22 }}>{String(n)}</Text>
      <Text fontSize={13} color={t.label} fontWeight={current ? 'semibold' : 'regular'} layout={{ flex: 1 }} numberOfLines={1}>{title}</Text>
      <Text fontSize={13} color={t.secondary}>{clock(end - start)}</Text>
    </View>
  )
}

export function DetailScreen({ id, nav }: { id: string; nav: Nav }) {
  const t = useTheme()
  const player = usePlayer()
  const dl = useDownloads()
  const r = useResource(() => abs.itemDetail(nav.server, id), [nav.server, id])
  const [about, setAbout] = useState(false)
  const moreTap = useTap(() => setAbout((a) => !a))
  const d = r.data
  if (!d) return <Page><Message text={r.error || 'Loading…'} /></Page>

  const playingThis = player.session?.itemId === d.id
  const progress = playingThis && d.duration ? player.position / d.duration : d.progress
  const kept = dl.byId[d.id]
  const paras = paragraphs(d.description)
  const facts = [d.genres[0], d.publishedYear, lengthText(d.duration)].filter(Boolean).join(' · ')
  const playLabel = playingThis ? (player.playing ? 'Pause' : 'Resume') : progress > 0 && progress < 1 ? 'Continue' : progress >= 1 ? 'Play Again' : 'Play'

  return (
    <Page>
      <View layout={{ flexDirection: 'row', gap: 40, paddingVertical: 24, paddingHorizontal: 30, marginBottom: 20 }} style={{ background: t.card, cornerRadius: 12 }}>
        <Cover src={d.cover} size={200} radius={8} title={d.title} />
        <View layout={{ flex: 1, gap: 4, justifyContent: 'center' }}>
          {d.seriesName ? <Text fontSize={11} fontWeight="semibold" color={t.secondary}>{d.seriesSequence ? `Book ${d.seriesSequence} of ${d.seriesName}` : d.seriesName}</Text> : null}
          <Text fontSize={26} fontWeight="bold" color={t.label}>{d.title}</Text>
          {d.subtitle ? <Text fontSize={15} color={t.secondary}>{d.subtitle}</Text> : null}
          <Link text={d.author} color={t.accent} onPress={() => { if (d.authorId) nav.push({ kind: 'author', id: d.authorId }) }} />
          {d.narrator ? <Text fontSize={13} color={t.secondary}>Narrated by {d.narrator}</Text> : null}
          <Text fontSize={11} color={t.secondary}>{facts}</Text>
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
            <View layout={{ width: 120, height: 4 }} style={{ background: t.track, cornerRadius: 2 }}>
              <View layout={{ width: Math.max(0, 120 * Math.min(1, progress)), height: 4 }} style={{ background: t.secondary, cornerRadius: 2 }} />
            </View>
            <Text fontSize={11} color={t.secondary}>{progress >= 1 ? 'Finished' : progress > 0 ? leftText(d.duration, progress) : lengthText(d.duration)}</Text>
          </View>
          <View layout={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
            <Button title={player.loading === d.id ? 'Starting…' : playLabel} variant="default" accessibilityLabel={playLabel}
              onPress={() => { if (playingThis) player.toggle(); else void player.play(d.id) }} />
            <Button
              title={kept?.state === 'done' ? 'Remove Download' : kept?.state === 'downloading' ? `Downloading ${percentText(kept.progress)}` : kept?.state === 'failed' ? 'Retry Download' : 'Download'}
              disabled={kept?.state === 'downloading'}
              onPress={() => void (kept?.state === 'done' ? dl.remove(d.id) : dl.start(d.id))}
            />
            {playingThis ? <Button title="Now Playing" onPress={() => nav.push({ kind: 'player' })} /> : null}
            <Button title={progress >= 1 ? 'Mark as Not Finished' : 'Mark as Finished'} onPress={() => void abs.markFinished(d.id, progress < 1).then(r.reload)} />
          </View>
        </View>
      </View>

      {paras.length ? (
        <View layout={{ gap: 8, marginBottom: 28, maxWidth: 640 }}>
          <Text fontSize={20} fontWeight="bold" color={t.label}>About</Text>
          {(about ? paras : paras.slice(0, 1)).map((p, i) => <Text key={i} fontSize={13} color={t.label} numberOfLines={about ? 0 : 4}>{p}</Text>)}
          <View gestureRecognizers={moreTap}><Text fontSize={13} fontWeight="semibold" color={t.accent}>{about ? 'Less' : 'More'}</Text></View>
        </View>
      ) : null}

      <View layout={{ gap: 12, marginBottom: 28 }}>
        <Text fontSize={20} fontWeight="bold" color={t.label}>Information</Text>
        {d.genres.length ? (
          <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {d.genres.map((g) => <View key={g} layout={{ paddingHorizontal: 12, paddingVertical: 4 }} style={{ background: t.fill, cornerRadius: 12 }}><Text fontSize={11} color={t.label}>{g}</Text></View>)}
          </View>
        ) : null}
        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 }}>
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
      </View>

      {d.chapters.length ? (
        <View layout={{ gap: 6, marginBottom: 28 }}>
          <View layout={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <Text fontSize={20} fontWeight="bold" color={t.label}>Chapters</Text>
            <Text fontSize={12} color={t.secondary}>{`${d.chapters.length} chapters · double-click to play`}</Text>
          </View>
          <View>
            {d.chapters.map((c, i) => (
              <ChapterRow key={c.id} t={t} n={i + 1} title={c.title} start={c.start} end={c.end}
                current={playingThis && player.position >= c.start && player.position < c.end}
                onPlay={() => { if (playingThis) player.seek(c.start); else void player.play(d.id, c.start) }} />
            ))}
          </View>
        </View>
      ) : null}

      {d.moreInSeries.length ? (
        <View layout={{ marginBottom: 28 }}>
          <Shelf title={`More in ${d.seriesName}`} width={d.moreInSeries.length * 148 - 20}>
            {d.moreInSeries.map((b) => <BookCard key={b.id} book={b} actions={nav.actions} />)}
          </Shelf>
        </View>
      ) : null}
      {d.moreByAuthor.length ? (
        <Shelf title={`More by ${d.author}`} width={d.moreByAuthor.length * 148 - 20}>
          {d.moreByAuthor.map((b) => <BookCard key={b.id} book={b} actions={nav.actions} />)}
        </Shelf>
      ) : null}
    </Page>
  )
}
