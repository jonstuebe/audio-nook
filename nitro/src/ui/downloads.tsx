// Downloads (app.contract's fetchTracks / sendQueued tasks): the kept books, a loop that moves the
// one downloading on a track at a time, and the progress queue sent again every 30 s.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { DownloadInfo } from '../data/types'
import { DesktopApp, isMacOS } from 'nitro-ui-desktop'
import { abs } from '../platform'
import { sizeText } from './format'

export type DownloadsApi = {
  list: DownloadInfo[]
  byId: Record<string, DownloadInfo>
  doneCount: number
  pending: number
  /** Books queued, downloading or paused. */
  activeCount: number
  /** Bytes in and in all, over the books queued or downloading (for the toolbar's ring). */
  overall: { received: number; total: number }
  /** Seconds left for a downloading book at its recent speed, or 0 when not known yet. */
  secondsLeft(id: string): number
  start(id: string): Promise<void>
  pause(id: string): Promise<void>
  resume(id: string): Promise<void>
  /** Stops a download and deletes what it had, or removes a downloaded book. */
  remove(id: string): Promise<void>
  clearFinished(): Promise<void>
  error: string
}

const Ctx = createContext<DownloadsApi | null>(null)
export const useDownloads = () => {
  const d = useContext(Ctx)
  if (!d) throw new Error('useDownloads outside DownloadsProvider')
  return d
}

export function DownloadsProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<DownloadInfo[]>([])
  const [pending, setPending] = useState(0)
  const [error, setError] = useState('')
  const [wake, setWake] = useState(0)
  const stepping = useRef(false)
  // Bytes per second for each book, smoothed, from successive reads.
  const speed = useRef(new Map<string, { at: number; received: number; rate: number }>())

  const refresh = useCallback(async () => {
    const next = await abs.downloads()
    const now = Date.now()
    for (const d of next) {
      if (d.state !== 'downloading') { speed.current.delete(d.id); continue }
      const last = speed.current.get(d.id)
      if (!last) { speed.current.set(d.id, { at: now, received: d.received, rate: 0 }); continue }
      const dt = (now - last.at) / 1000
      if (dt < 0.2) continue
      const instant = Math.max(0, (d.received - last.received) / dt)
      speed.current.set(d.id, { at: now, received: d.received, rate: last.rate ? last.rate * 0.7 + instant * 0.3 : instant })
    }
    setList(next)
    setPending((await abs.pendingSync()).count)
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  // The Dock icon's badge counts the books still to download, as Mail counts unread mail.
  const inFlight = list.filter((d) => d.state === 'downloading' || d.state === 'queued').length
  useEffect(() => {
    if (!isMacOS()) return
    DesktopApp.setDockBadge(inFlight > 0 ? String(inFlight) : '')
    return () => DesktopApp.setDockBadge('')
  }, [inFlight])

  // One book at a time, a track per step; when it ends (finished, paused, failed, removed) the
  // next queued book starts. A start or a resume while the loop runs is picked up by its next
  // turn; `wake` starts the loop when it has stopped.
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])
  const kicked = useRef(false)
  useEffect(() => {
    if (stepping.current) { kicked.current = true; return }
    stepping.current = true
    void (async () => {
      try {
        while (alive.current) {
          kicked.current = false
          const id = await abs.nextDownload()
          if (!id) { if (kicked.current) continue; break }
          const r = await abs.downloadNext(id)
          await refresh()
          if (!r.ok) setError(r.error)
        }
      } finally {
        stepping.current = false
      }
    })()
  }, [wake, refresh])

  // Live progress twice a second while a book downloads or waits to: a queued book turns to
  // downloading inside the loop's step, which only reads the list again once the track is done.
  const downloading = list.some((d) => d.state === 'downloading' || d.state === 'queued')
  useEffect(() => {
    if (!downloading) return
    const timer = setInterval(() => { void refresh() }, 500)
    return () => clearInterval(timer)
  }, [downloading, refresh])

  // Places waiting for the server: re-counted whenever the queue changes (a sync that failed
  // queues one), sent again every 30 s while any wait, and at once on launch (with the place
  // NookAudio kept when the app last quit) and when the Mac wakes.
  useEffect(() => abs.onQueueChange(setPending), [])
  useEffect(() => {
    void (async () => {
      await abs.recoverQuitPlace().catch(() => null)
      setPending((await abs.flushProgress()).count)
    })()
    if (!isMacOS()) return
    const sub = DesktopApp.onPowerEvent((e) => {
      if (e === 'didWake') void abs.flushProgress().then((r) => setPending(r.count))
    })
    return () => sub.remove()
  }, [])
  useEffect(() => {
    if (pending <= 0) return
    const timer = setInterval(async () => {
      setPending((await abs.flushProgress()).count)
    }, 30000)
    return () => clearInterval(timer)
  }, [pending])

  const api = useMemo<DownloadsApi>(() => {
    const byId: Record<string, DownloadInfo> = {}
    for (const d of list) byId[d.id] = d
    const running = list.filter((d) => d.state === 'downloading' || d.state === 'queued')
    return {
      list, byId, pending, error,
      doneCount: list.filter((d) => d.state === 'done').length,
      activeCount: list.filter((d) => d.state === 'downloading' || d.state === 'queued' || d.state === 'paused').length,
      overall: { received: running.reduce((s, d) => s + d.received, 0), total: running.reduce((s, d) => s + d.total, 0) },
      secondsLeft: (id) => {
        const d = byId[id], rate = speed.current.get(id)?.rate ?? 0
        return d && rate > 0 && d.total > d.received ? (d.total - d.received) / rate : 0
      },
      start: async (id) => {
        setError('')
        const r = await abs.startDownload(id)
        if (!r.ok) setError(r.error)
        await refresh()
        setWake((w) => w + 1)
      },
      pause: async (id) => {
        await abs.pauseDownload(id)
        await refresh()
      },
      resume: async (id) => {
        setError('')
        await abs.resumeDownload(id)
        await refresh()
        setWake((w) => w + 1)
      },
      remove: async (id) => {
        await abs.removeDownload(id)
        await refresh()
      },
      clearFinished: async () => {
        await abs.clearFinishedDownloads()
        await refresh()
      },
    }
  }, [list, pending, error, refresh])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

/** What a download row says under its title: "12.4 MB of 30 MB · 2 min left", "Paused", "Queued". */
export function downloadStatus(d: DownloadInfo, secondsLeft: number): string {
  const of = d.total ? `${sizeText(d.received)} of ${sizeText(d.total)}` : `${d.tracksDone} of ${d.tracksTotal} files`
  switch (d.state) {
    case 'queued': return d.received ? `Queued · ${of}` : 'Queued'
    case 'paused': return `Paused · ${of}`
    case 'failed': return d.error || 'Download failed'
    case 'done': return sizeText(d.bytes || d.total)
    default: return secondsLeft > 0 ? `${of} · ${timeLeftText(secondsLeft)}` : of
  }
}

export function timeLeftText(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} s left`
  if (seconds < 3600) return `${Math.round(seconds / 60)} min left`
  return `${Math.floor(seconds / 3600)} h ${Math.round((seconds % 3600) / 60)} min left`
}
