// The player: one listening session at a time, played by NookAudio and synced to the server, as
// app.contract's player state and actions did (session, sync every 15 s and on pause, close when
// another book starts, a renewed token when the audio stops loading).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { NookAudio } from 'app-nookaudio'
import { DesktopApp } from 'nitro-ui-desktop'
import type { PlaySession } from '../data/types'
import { createSeekSync } from '../data/seekSync'
import { abs, prefs } from '../platform'

const SYNC_EVERY_MS = 15000

export type PlayerApi = {
  session: PlaySession | null
  position: number
  playing: boolean
  buffering: boolean
  error: string
  rate: number
  volume: number
  loading: string
  play(id: string, at?: number): Promise<void>
  toggle(): void
  seek(position: number): void
  skip(by: number): void
  chapter(step: -1 | 1): void
  setRate(rate: number): void
  setVolume(volume: number): void
  stop(): Promise<void>
}

const Ctx = createContext<PlayerApi | null>(null)
export const usePlayer = () => {
  const p = useContext(Ctx)
  if (!p) throw new Error('usePlayer outside PlayerProvider')
  return p
}

// The player for trees outside the main window's (the Mini Player window): the provider publishes
// its api here on every change, and useSharedPlayer reads it.
let shared: PlayerApi | null = null
const sharedListeners = new Set<() => void>()
export function useSharedPlayer(): PlayerApi | null {
  return useSyncExternalStore((f) => { sharedListeners.add(f); return () => { sharedListeners.delete(f) } }, () => shared)
}

export function chapterIndex(session: PlaySession | null, at: number): number {
  if (!session) return 0
  return Math.max(0, session.chapters.filter((c) => c.start <= at + 0.5).length - 1)
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<PlaySession | null>(null)
  const [position, setPosition] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [buffering, setBuffering] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState('')
  const [rate, setRateState] = useState(() => prefs.get('rate', 1))
  const [volume, setVolumeState] = useState(() => prefs.get('volume', 1))

  // What the sync needs between renders.
  const live = useRef({ session: null as PlaySession | null, lastSynced: 0, listenedSince: 0, lastTick: 0, position: 0, playing: false, renewed: false })

  const sync = useCallback(async (verb: 'sync' | 'close') => {
    const l = live.current
    const s = l.session
    if (!s) return
    const listened = Math.round(l.listenedSince)
    l.listenedSince = 0
    l.lastSynced = Date.now()
    const call = verb === 'sync' ? abs.syncSession : abs.closeSession
    await call(s.id, s.itemId, l.position, listened, s.duration, Date.now()).catch((e) => console.warn('[player] sync failed', e))
  }, [])

  // NookAudio's copy of the place, for the quit hook (setQuitPlace): kept current on every tick,
  // play, pause and seek; cleared when nothing is playing.
  const keepForQuit = useCallback(() => {
    const l = live.current
    const s = l.session
    NookAudio.setQuitPlace(s ? abs.quitPlace(s.id, s.itemId, l.position, Math.round(l.listenedSince), s.duration) : '')
  }, [])

  // A seek while paused is synced a second after the last one.
  const seekSync = useMemo(() => createSeekSync(() => { void sync('sync') }), [sync])

  const load = useCallback((s: PlaySession, at: number) => {
    const urls = abs.trackUrls(s.tracks.map((t) => t.path))
    NookAudio.load(urls, s.tracks.map((t) => t.startOffset), at)
    NookAudio.setRate(rate)
    NookAudio.setVolume(volume)
    NookAudio.setNowPlaying(s.title, s.author, s.duration)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const play = useCallback(async (id: string, at?: number) => {
    const l = live.current
    if (l.session?.itemId === id && at === undefined) {
      NookAudio.play()
      return
    }
    if (l.session) {
      NookAudio.pause()
      await sync('close')
    }
    setLoading(id)
    setError('')
    try {
      const s = await abs.startPlayback(id)
      const start = at ?? s.currentTime
      l.session = s
      l.position = start
      l.renewed = false
      l.lastSynced = Date.now()
      setSession(s)
      setPosition(start)
      load(s, start)
      NookAudio.play()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading('')
    }
  }, [load, sync])

  const toggle = useCallback(() => {
    if (!live.current.session) return
    if (live.current.playing) {
      NookAudio.pause()
      void sync('sync')
    } else NookAudio.play()
  }, [sync])

  const seek = useCallback((to: number) => {
    const s = live.current.session
    if (!s) return
    const p = Math.max(0, Math.min(s.duration || Infinity, to))
    live.current.position = p
    setPosition(p)
    NookAudio.seek(p)
    keepForQuit()
    seekSync.seeked(live.current.playing)
  }, [keepForQuit, seekSync])

  const api = useMemo<PlayerApi>(() => ({
    session, position, playing, buffering, error, rate, volume, loading,
    play, toggle, seek,
    skip: (by) => seek(live.current.position + by),
    chapter: (step) => {
      const s = live.current.session
      if (!s || !s.chapters.length) return
      const i = chapterIndex(s, live.current.position)
      const c = s.chapters[i]
      // Back within the first 3 s of a chapter goes to the one before; otherwise to this one's start.
      const target = step < 0 ? (live.current.position - (c?.start ?? 0) > 3 ? i : i - 1) : i + 1
      if (target < 0) seek(0)
      else if (target < s.chapters.length) seek(s.chapters[target].start)
    },
    setRate: (r) => {
      setRateState(r)
      prefs.set('rate', r)
      NookAudio.setRate(r)
    },
    setVolume: (v) => {
      setVolumeState(v)
      prefs.set('volume', v)
      NookAudio.setVolume(v)
    },
    stop: async () => {
      NookAudio.pause()
      seekSync.cancel()
      await sync('close')
      NookAudio.unload()
      live.current.session = null
      keepForQuit()
      setSession(null)
      setPlaying(false)
    },
  }), [session, position, playing, buffering, error, rate, volume, loading, play, toggle, seek, sync, seekSync, keepForQuit])

  // Reads where the player is four times a second.
  useEffect(() => {
    const timer = setInterval(() => {
      const l = live.current
      if (!l.session) return
      const st = NookAudio.getState()
      const now = Date.now()
      if (l.playing && st.playing && l.lastTick) l.listenedSince += (now - l.lastTick) / 1000
      l.lastTick = now
      l.position = st.position
      setPosition(st.position)
      if (st.playing !== l.playing) {
        l.playing = st.playing
        setPlaying(st.playing)
        if (!st.playing) void sync('sync')
      }
      setBuffering(st.buffering)
      if (st.ended) {
        l.playing = false
        setPlaying(false)
      }
      if (st.error && !l.renewed && !l.session.id.startsWith('local:')) {
        // An access token that expired mid-book: renew it and load the audio again where it was.
        l.renewed = true
        const at = l.position
        abs.renewToken().then((r) => {
          if (r.ok && l.session) {
            load(l.session, at)
            NookAudio.play()
          } else setError(r.error || st.error)
        })
      } else if (st.error) setError(st.error)
      if (l.playing && now - l.lastSynced > SYNC_EVERY_MS) void sync('sync')
      keepForQuit()
    }, 250)
    return () => clearInterval(timer)
  }, [load, sync, keepForQuit])

  // The Mac going to sleep: send the place now, as a pause would.
  useEffect(() => {
    const sub = DesktopApp.onPowerEvent((e) => { if (e === 'willSleep' && live.current.session) void sync('sync') })
    return () => sub.remove()
  }, [sync])

  useEffect(() => {
    shared = api
    sharedListeners.forEach((f) => f())
  }, [api])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}
