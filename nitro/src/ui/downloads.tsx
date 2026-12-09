// Downloads (app.contract's fetchTracks / sendQueued tasks): the kept books, a loop that moves the
// one downloading on a track at a time, and the progress queue sent again every 30 s.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { DownloadInfo } from '../data/types'
import { DesktopApp, isMacOS } from 'nitro-ui-desktop'
import { abs } from '../platform'

export type DownloadsApi = {
  list: DownloadInfo[]
  byId: Record<string, DownloadInfo>
  doneCount: number
  pending: number
  start(id: string): Promise<void>
  remove(id: string): Promise<void>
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
  const stepping = useRef(false)

  const refresh = useCallback(async () => {
    setList(await abs.downloads())
    setPending((await abs.pendingSync()).count)
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const active = list.find((d) => d.state === 'downloading')?.id ?? ''
  // The Dock icon's badge counts the books still downloading, as Mail counts unread mail.
  const inFlight = list.filter((d) => d.state === 'downloading').length
  useEffect(() => {
    if (!isMacOS()) return
    DesktopApp.setDockBadge(inFlight > 0 ? String(inFlight) : '')
    return () => DesktopApp.setDockBadge('')
  }, [inFlight])
  useEffect(() => {
    if (!active) return
    let stopped = false
    const pump = async () => {
      while (!stopped) {
        if (stepping.current) return
        stepping.current = true
        const r = await abs.downloadNext(active).finally(() => { stepping.current = false })
        await refresh()
        if (!r.ok) setError(r.error)
        if (!r.ok || r.finished) return
      }
    }
    void pump()
    return () => { stopped = true }
  }, [active, refresh])

  useEffect(() => {
    const timer = setInterval(async () => {
      if (pending > 0) setPending((await abs.flushProgress()).count)
    }, 30000)
    return () => clearInterval(timer)
  }, [pending])

  const api = useMemo<DownloadsApi>(() => {
    const byId: Record<string, DownloadInfo> = {}
    for (const d of list) byId[d.id] = d
    return {
      list, byId, pending, error,
      doneCount: list.filter((d) => d.state === 'done').length,
      start: async (id) => {
        setError('')
        const r = await abs.startDownload(id)
        if (!r.ok) setError(r.error)
        await refresh()
      },
      remove: async (id) => {
        await abs.removeDownload(id)
        await refresh()
      },
    }
  }, [list, pending, error, refresh])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}
