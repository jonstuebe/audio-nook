// Offline listening: books downloaded to disk, and listening progress queued until the server
// can take it. Ported from app/offline.ts.
//
// What changed from the Exact version: Exact's `storage.fs` (JSON files under app:/data) and
// `fetch`'s `exactBodyTo` (a body written straight to a file) have no NitroUI equivalent. The
// index and the progress queue are now JSON strings in MMKV (`storage.kv`), and each track and
// cover is fetched into its file by NookAudio's native URLSession download (`storage.files`), so
// the bytes still never enter JavaScript. The logic (plan, one track per step, cancel, the queue
// and its overtaken/taken checks) is unchanged.
import type { Chapter, Storage } from './types'
import { htmlToText } from './text'

const INDEX = 'downloads.index'
const QUEUE = 'progress.queue'

export type Track = { remote: string; startOffset: number; duration: number; size: number; file: string; done: boolean; bytes: number }
export type Entry = {
  id: string; libraryId: string; title: string; author: string; narrator: string; description: string
  duration: number; chapters: Chapter[]; tracks: Track[]; cover: string
  state: 'downloading' | 'done' | 'failed'; error: string; position: number
}
export type Queued = { libraryItemId: string; currentTime: number; duration: number; progress: number; isFinished: boolean; at?: number; base?: number }

/** A fetch through the sign-in: refreshed and asked again once on a 401 (abs.ts's). */
export type Authed = (path: string, init?: RequestInit) => Promise<Response>
/** The server address and a current token, for native downloads that can't go through `fetch`. */
export type Signed = () => Promise<{ server: string; token: string }>

function readJson<T>(storage: Storage, key: string, empty: T): T {
  const raw = storage.kv.getString(key)
  if (!raw) return empty
  try { return JSON.parse(raw) as T } catch { return empty }
}
const writeJson = (storage: Storage, key: string, value: unknown) => storage.kv.set(key, JSON.stringify(value))

// One writer at a time for the index: a step, a cancel and a sync may answer together.
let chain: Promise<unknown> = Promise.resolve()
function locked<T>(work: () => Promise<T> | T): Promise<T> {
  const next = chain.then(work, work)
  chain = next.catch(() => undefined)
  return next
}
export const index = async (storage: Storage) => readJson<Record<string, Entry>>(storage, INDEX, {})
const update = (storage: Storage, change: (all: Record<string, Entry>) => void) =>
  locked(() => {
    const all = readJson<Record<string, Entry>>(storage, INDEX, {})
    change(all)
    writeJson(storage, INDEX, all)
    return all
  })

const jobs = new Map<string, string>()
let nextJob = 1

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const names = (v: unknown) => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : str(x?.name))).filter(Boolean).join(', ') : '')
const dirOf = (storage: Storage, id: string) => `${storage.files.root}/${encodeURIComponent(id)}`

/** Fetches a server path (or absolute URL) to a file with the current token; one retry after a refresh. */
async function fetchTo(storage: Storage, signed: Signed, refresh: () => Promise<unknown>, job: string, path: string, to: string) {
  const go = async () => {
    const s = await signed()
    const url = /^https?:/.test(path) ? path : `${s.server}${path}`
    return storage.files.download(job, url, { authorization: `Bearer ${s.token}` }, to)
  }
  const got = await go()
  if (got.status !== 401) return got
  await refresh()
  return go()
}

/** Plans a book's download: its metadata, cover and track list, kept before any audio. */
export async function plan(storage: Storage, authed: Authed, signed: Signed, refresh: () => Promise<unknown>, id: string): Promise<void> {
  const res = await authed(`/api/items/${encodeURIComponent(id)}?expanded=1&include=progress`)
  if (!res.ok) throw new Error(`The server answered ${res.status} for the book.`)
  const item = (await res.json()) as {
    id: string; libraryId?: string; userMediaProgress?: { currentTime?: number } | null
    media: { metadata: Record<string, unknown>; duration?: number; chapters?: { title?: string; start?: number; end?: number }[]
      tracks?: { startOffset?: number; duration?: number; contentUrl: string; metadata?: { size?: number; ext?: string } }[] }
  }
  const dir = dirOf(storage, id)
  const m = item.media.metadata
  // The cover needs no sign-in on ABS; one the server lacks leaves the book without.
  let cover = ''
  try {
    const got = await fetchTo(storage, signed, refresh, `cover-${id}`, `/api/items/${encodeURIComponent(id)}/cover`, `${dir}/cover`)
    if (got.status >= 200 && got.status < 300) cover = `${dir}/cover`
  } catch {}
  const tracks = (item.media.tracks ?? []).map((t, i) => ({
    remote: t.contentUrl, startOffset: num(t.startOffset), duration: num(t.duration),
    size: num(t.metadata?.size), file: `${dir}/track-${i}${str(t.metadata?.ext) || ''}`, done: false, bytes: 0,
  }))
  if (!tracks.length) throw new Error('This book has no audio to download.')
  await update(storage, (all) => {
    all[id] = {
      id, libraryId: str(item.libraryId), title: str(m.title) || 'Untitled', author: names(m.authors) || str(m.authorName),
      narrator: names(m.narrators) || str(m.narratorName), description: htmlToText(str(m.description)),
      duration: num(item.media.duration), cover, tracks, state: 'downloading', error: '',
      // Where the listener is now, so the book opens there with no network.
      position: Math.max(all[id]?.position ?? 0, num(item.userMediaProgress?.currentTime)),
      chapters: (item.media.chapters ?? []).map((c, i) => ({ id: i, title: str(c.title) || `Chapter ${i + 1}`, start: num(c.start), end: num(c.end) })),
    }
  })
}

/** Downloads a book's next track; `finished` once every track is on disk. */
export async function step(storage: Storage, signed: Signed, refresh: () => Promise<unknown>, id: string): Promise<{ finished: boolean }> {
  const entry = (await index(storage))[id]
  if (!entry || entry.state !== 'downloading') return { finished: entry?.state === 'done' }
  const at = entry.tracks.findIndex((t) => !t.done)
  if (at < 0) {
    await update(storage, (all) => { if (all[id]) all[id].state = 'done' })
    return { finished: true }
  }
  const job = `dl-${nextJob++}`
  jobs.set(id, job)
  let cancelled = false
  try {
    const res = await fetchTo(storage, signed, refresh, job, entry.tracks[at].remote, entry.tracks[at].file)
    if (jobs.get(id) !== job) { cancelled = true; return { finished: false } }
    if (res.status < 200 || res.status >= 300) throw new Error(`The server answered ${res.status} for track ${at + 1}.`)
    const all = await update(storage, (all) => {
      const e = all[id]
      if (!e || e.state !== 'downloading') return // cancelled meanwhile
      e.tracks[at] = { ...e.tracks[at], done: true, bytes: res.bytes, size: e.tracks[at].size || res.bytes }
      if (e.tracks.every((t) => t.done)) e.state = 'done'
    })
    return { finished: all[id]?.state === 'done' }
  } catch (e) {
    if (cancelled || jobs.get(id) !== job) return { finished: false }
    await update(storage, (all) => { if (all[id]) { all[id].state = 'failed'; all[id].error = (e as Error).message } })
    throw e
  } finally {
    if (jobs.get(id) === job) jobs.delete(id)
  }
}

/** Stops a book's download, or removes a downloaded book, and deletes its files. */
export async function remove(storage: Storage, id: string): Promise<void> {
  const job = jobs.get(id)
  jobs.delete(id)
  if (job) storage.files.cancel(job)
  await storage.files.remove(dirOf(storage, id)).catch(() => undefined)
  await update(storage, (all) => { delete all[id] })
}

/** Where a downloaded book was left, kept beside it as it plays. */
export const remember = (storage: Storage, id: string, position: number) =>
  update(storage, (all) => { if (all[id]) all[id].position = position })

// Where the server has each book, as far as this app has seen: the place a session began at or
// took, or the server answered when asked. A queued entry carries it as its `base`.
const seen = new Map<string, number>()
export const sawPlace = (id: string, currentTime: number) => { seen.set(id, currentTime) }

/** Queues one book's progress (replacing what was queued for it) and sends the queue. */
export async function queue(storage: Storage, authed: Authed, item: Queued): Promise<number> {
  await locked(() => {
    const all = readJson<Queued[]>(storage, QUEUE, []).filter((q) => q.libraryItemId !== item.libraryItemId)
    writeJson(storage, QUEUE, [...all, { ...item, base: seen.get(item.libraryItemId) }])
  })
  return flush(storage, authed, item.libraryItemId)
}

/** Forgets what is queued for a book: the server has just taken a newer place for it. */
export const unqueue = (storage: Storage, id: string) =>
  locked(() => {
    const all = readJson<Queued[]>(storage, QUEUE, [])
    if (all.some((q) => q.libraryItemId === id)) writeJson(storage, QUEUE, all.filter((q) => q.libraryItemId !== id))
  })

/** Sends what is queued; what the server can't take now stays. Answers how many remain.
 * `fresh` names the book whose place was queued this moment, sent as a session's sync would be.
 * An entry that waited is first checked against the server, and dropped when another device has
 * moved the book on since. */
export async function flush(storage: Storage, authed: Authed, fresh = ''): Promise<number> {
  return locked(async () => {
    const all = readJson<Queued[]>(storage, QUEUE, [])
    if (!all.length) return 0
    const sending: Queued[] = []
    try {
      for (const q of all) if (q.libraryItemId === fresh || !(await overtaken(authed, q))) sending.push(q)
      if (sending.length) {
        const body = sending.map(({ at, base, ...q }) => (at ? { ...q, lastUpdate: at } : q))
        const res = await authed('/api/me/progress/batch/update', { method: 'PATCH', body: JSON.stringify(body) })
        if (!res.ok) return all.length
      }
    } catch {
      return all.length // offline: try again later
    }
    // The batch answers 200 even for an update it only logged as an error, so each book's
    // progress is read back, and one the server didn't take stays queued.
    const left: Queued[] = []
    for (const q of sending) {
      if (await taken(authed, q)) sawPlace(q.libraryItemId, q.currentTime)
      else left.push(q)
    }
    writeJson(storage, QUEUE, left)
    return left.length
  })
}

async function overtaken(authed: Authed, q: Queued): Promise<boolean> {
  if (!q.at) return false
  const res = await authed(`/api/me/progress/${encodeURIComponent(q.libraryItemId)}`)
  if (res.status === 404) return false
  if (!res.ok) throw new Error(`The server answered ${res.status}.`)
  const p = (await res.json().catch(() => null)) as { currentTime?: number; lastUpdate?: number } | null
  if (q.base !== undefined && Math.abs(num(p?.currentTime) - q.base) < 1) return false
  return num(p?.lastUpdate) > q.at
}

async function taken(authed: Authed, q: Queued): Promise<boolean> {
  try {
    const res = await authed(`/api/me/progress/${encodeURIComponent(q.libraryItemId)}`)
    if (!res.ok) return false
    const p = (await res.json().catch(() => null)) as { currentTime?: number; isFinished?: boolean } | null
    return !!p && (q.isFinished ? !!p.isFinished : Math.abs(num(p.currentTime) - q.currentTime) < 1)
  } catch {
    return false
  }
}

export const queued = async (storage: Storage) => readJson<Queued[]>(storage, QUEUE, []).length
