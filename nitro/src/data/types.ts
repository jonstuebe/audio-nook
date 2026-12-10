// The shapes the screens read, as app.contract declared them, and the two places data is kept.

/** Secrets: the server, the tokens, the user (the Keychain in the app; memory in tests). */
export type Store = {
  get(key: string): string | undefined
  set(key: string, value: string): void
  forget(key: string): void
}

/** Small JSON documents (the downloads index, the progress queue): MMKV in the app. */
export type KeyValue = {
  getString(key: string): string | undefined
  set(key: string, value: string): void
}

/** Files on disk for downloads: NookAudio's native file calls in the app. */
export type Files = {
  /** Absolute directory the downloads live under. */
  root: string
  /** Fetches `url` straight into the file at `to`; answers the HTTP status and the bytes written.
   * `resumeFrom` names a file of resume data a pause left (or ''); it is used up either way. */
  download(job: string, url: string, headers: Record<string, string>, to: string, resumeFrom: string): Promise<{ status: number; bytes: number }>
  cancel(job: string): void
  /** Stops a download keeping what it has, its resume data written to `resumeTo`; false when
   * nothing could be kept (the server takes no ranges). The download's promise rejects. */
  pause(job: string, resumeTo: string): Promise<boolean>
  /** Bytes of a running download so far (a resumed one counting what it had), and its size or 0. */
  progress(job: string): { received: number; expected: number }
  remove(path: string): Promise<void>
  /** Where NookAudio writes the place it couldn't send when the app quit. */
  quitFile: string
  /** A file's text, deleting the file; '' when there is none. */
  takeText(path: string): string
}

export type Storage = { kv: KeyValue; files: Files }

export function memoryStore(initial: Record<string, string> = {}): Store {
  const v: Record<string, string> = { ...initial }
  return { get: (k) => v[k], set: (k, x) => { v[k] = x }, forget: (k) => { delete v[k] } }
}
export function memoryKv(): KeyValue {
  const v = new Map<string, string>()
  return { getString: (k) => v.get(k), set: (k, x) => { v.set(k, x) } }
}

export type Reply = { ok: boolean; error: string }
export type Session = { signedIn: boolean; server: string; username: string; ended: boolean }
export type Library = { id: string; name: string; icon: string }
export type Book = { id: string; title: string; author: string; cover: string; duration: number; progress: number; series: string }
export type BookPage = { total: number; books: Book[] }
export type Chapter = { id: number; title: string; start: number; end: number }
export type AuthorCard = { id: string; name: string; image: string; count: number }
export type GroupCard = { id: string; name: string; count: number; covers: string[] }
export type GroupPage = { total: number; cards: GroupCard[] }
export type Shelf = { id: string; label: string; kind: string; books: Book[]; series: GroupCard[]; authors: AuthorCard[] }
export type Home = { shelves: Shelf[] }
export type AuthorPage = { id: string; name: string; image: string; description: string; books: Book[]; series: GroupCard[] }
export type SeriesPage = { id: string; name: string; entries: { sequence: string; book: Book }[] }
export type CollectionPage = { id: string; name: string; description: string; books: Book[] }
export type SearchResults = { query: string; books: Book[]; authors: { id: string; name: string }[] }
export type Detail = {
  id: string; title: string; subtitle: string; author: string; authorId: string; narrator: string; description: string
  cover: string; duration: number; progress: number; currentTime: number; chapters: Chapter[]
  seriesId: string; seriesName: string; seriesSequence: string; genres: string[]; publishedYear: string
  publisher: string; language: string; isbn: string; asin: string; size: number
  moreInSeries: Book[]; moreByAuthor: Book[]
}
export type Track = { index: number; startOffset: number; duration: number; path: string }
export type PlaySession = {
  id: string; itemId: string; title: string; author: string; cover: string; duration: number
  currentTime: number; chapters: Chapter[]; tracks: Track[]
}
/** `queued` waits its turn; one book at a time is `downloading`; `paused` keeps what it has. */
export type DownloadState = 'queued' | 'downloading' | 'paused' | 'done' | 'failed'
export type DownloadInfo = {
  id: string; title: string; author: string; cover: string; duration: number; state: DownloadState; error: string
  tracksDone: number; tracksTotal: number; progress: number; listened: number; bytes: number
  /** Bytes on disk so far, counting the track in flight, and the book's whole size (0 when unknown). */
  received: number; total: number
  /** When it was asked for and when it finished (ms since 1970; 0 when not yet). */
  addedAt: number; finishedAt: number
  /** Cleared from the Downloads popover's finished rows; still kept on disk. */
  cleared: boolean
}
