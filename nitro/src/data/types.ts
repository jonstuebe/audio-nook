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
  /** Fetches `url` straight into the file at `to`; answers the HTTP status and the bytes written. */
  download(job: string, url: string, headers: Record<string, string>, to: string): Promise<{ status: number; bytes: number }>
  cancel(job: string): void
  remove(path: string): Promise<void>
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
export type DownloadInfo = {
  id: string; title: string; author: string; cover: string; duration: number; state: string; error: string
  tracksDone: number; tracksTotal: number; progress: number; listened: number; bytes: number
}
