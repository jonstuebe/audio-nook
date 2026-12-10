// Audio Nook's data module: every call to the Audiobookshelf server, and the sign-in it keeps.
// Ported from app/app.ts. The logic is unchanged; what changed is only how it reaches the host:
// - `fetch` is nitro-networking's global (Exact's `exactTimeout` is dropped: no per-request timeout).
// - `store` is the Keychain-backed store in store.ts (Exact's `secret.keep` grants).
// - `storage` is MMKV plus NookAudio's native downloads (Exact's `storage.fs` and `exactBodyTo`).
// - Exact's `Sources` table answered resources by name; `createAbs` binds it to a store and
//   storage and exposes each source as a typed method (see the bottom of this file).
import * as offline from './offline'
import { htmlToText } from './text'
import type {
  AuthorCard, AuthorPage, Book, BookPage, Chapter, CollectionPage, Detail, DownloadInfo, GroupCard, GroupPage, Home,
  Library, PlaySession, Reply, SearchResults, SeriesPage, Session, Storage, Store,
} from './types'

// The mock server (app/mock/server.ts, run with `bun app/mock/server.ts`).
export const MOCK_SERVER = 'http://127.0.0.1:13378'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Src = (args: any[], store: Store, storage: Storage) => any

const ok: Reply = { ok: true, error: '' };
const refused = (error: string): Reply => ({ ok: false, error });

function signedIn(store: Store) {
  const server = store.get('abs-server'), token = store.get('abs-token');
  return server && token ? { server, token, refresh: store.get('abs-refresh') ?? '', username: store.get('abs-user') ?? '' } : null;
}

// Forgets the sign-in (the server's address stays, for the form). A resource that meets this
// fails with reason `signed-out`, and the view shows the sign-in form.
function forgetSignIn(store: Store, ended = true) {
  if (ended) store.set('abs-ended', '1');
  else store.forget('abs-ended');
  store.forget('abs-token');
  store.forget('abs-refresh');
  store.forget('abs-user');
}
const signedOut = () => Object.assign(new Error('Your session has ended. Sign in again.'), { reason: 'signed-out' });

// ABS 2.26+ (and 3.x) hands out short-lived JWT access tokens (1 h by default) and a refresh
// token that rotates on every use (server/Auth.js `/auth/refresh`, auth/TokenManager.js). A
// legacy server's `user.token` never expires and comes with no refresh token.
type Tokens = { accessToken?: string | null; refreshToken?: string | null; token?: string | null; username?: string };
const accessOf = (u: Tokens | undefined) => u?.accessToken || u?.token || '';

// One refresh at a time: requests that meet a 401 together share it, because the refresh token
// they hold is spent by the first.
let refreshing: Promise<string> | null = null;
function refreshAccess(store: Store): Promise<string> {
  refreshing ??= (async () => {
    const s = signedIn(store);
    if (!s) throw signedOut();
    if (!s.refresh) {
      forgetSignIn(store);
      throw signedOut();
    }
    const res = await fetch(`${s.server}/auth/refresh`, {
      method: 'POST',
            headers: { 'x-refresh-token': s.refresh, 'content-type': 'application/json' },
    } as RequestInit);
    if (res.status === 401 || res.status === 403) {
      forgetSignIn(store);
      throw signedOut();
    }
    if (!res.ok) throw new Error(`The server answered ${res.status} refreshing the sign-in.`);
    const body = (await res.json().catch(() => null)) as { user?: Tokens } | null;
    const access = accessOf(body?.user);
    if (!access) throw new Error('The server’s refresh reply had no access token.');
    store.set('abs-token', access);
    if (body?.user?.refreshToken) store.set('abs-refresh', body.user.refreshToken);
    return access;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

const send = (server: string, token: string, path: string, init: RequestInit) =>
  fetch(`${server}${path}`, {
    ...init,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  } as RequestInit);

// One authorised request as a raw Response (a download to a file, a PATCH with no body back),
// refreshed and asked once more on a 401, as `api` is.
async function authed(store: Store, path: string, init: RequestInit = {}): Promise<Response> {
  const s = signedIn(store);
  if (!s) throw signedOut();
  const url = /^https?:/.test(path) ? path : `${s.server}${path}`;
  const go = (token: string) => fetch(url, {
        ...init,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  } as RequestInit);
  const res = await go(s.token);
  return res.status === 401 ? go(await refreshAccess(store)) : res;
}
const authedFor = (store: Store): offline.Authed => (path, init) => authed(store, path, init);
const signedFor = (store: Store): offline.Signed => async () => {
  const s = signedIn(store);
  if (!s) throw signedOut();
  return { server: s.server, token: s.token };
};

// One authorised request. A 401 refreshes the access token and asks once more; a refresh the
// server refuses signs out. A failed status throws, which fails the resource.
async function api(store: Store, path: string, init: RequestInit = {}): Promise<unknown> {
  const s = signedIn(store);
  if (!s) throw signedOut();
  let res = await send(s.server, s.token, path, init);
  if (res.status === 401) {
    res = await send(s.server, await refreshAccess(store), path, init);
    if (res.status === 401) {
      forgetSignIn(store);
      throw signedOut();
    }
  }
  if (!res.ok) throw new Error(`The server answered ${res.status} for ${path}.`);
  const text = await res.text();
  return text ? JSON.parse(text) : {};
}

// One authorised write whose reply has no JSON to read: ABS answers these a bare "OK"
// (`res.sendStatus(200)`), which `api` would fail to parse after the write had landed.
async function tell(store: Store, path: string, body: unknown, method: 'POST' | 'PATCH' = 'POST'): Promise<void> {
  const res = await authed(store, path, { method, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`The server answered ${res.status} for ${path}.`);
}

const withToken = (store: Store, path: string) => {
  const s = signedIn(store);
  return s ? `${s.server}${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(s.token)}` : '';
};
// ABS serves covers without auth (Auth.js `ignorePatterns`), so a cover URL never expires.
const coverUrl = (store: Store, id: string) => `${store.get('abs-server') ?? ''}/api/items/${encodeURIComponent(id)}/cover`;

// "http://host:port/", "http:/host:port" or "host:port" → "http://host:port": the origin typed.
function normalizeServer(raw: string): string | null {
  let s = raw.trim().replace(/\/+$/, '');
  if (!s) return null;
  // A scheme with too few or too many slashes (a typo, a paste) is still that scheme.
  const scheme = s.match(/^(https?):\/*/i);
  s = scheme ? `${scheme[1].toLowerCase()}://${s.slice(scheme[0].length)}` : `http://${s}`;
  try {
    const u = new URL(s);
    if (!u.host) return null;
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

type Item = { id: string; media: { metadata: Record<string, unknown>; duration?: number } };
type Progress = { libraryItemId: string; progress: number; currentTime: number; isFinished: boolean };
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

async function progressMap(store: Store): Promise<Map<string, Progress>> {
  const me = (await api(store, '/api/me')) as { mediaProgress?: Progress[] };
  return new Map((me.mediaProgress ?? []).map((p) => [p.libraryItemId, p]));
}

// A shelf beside a book: the books an endpoint answers (a series' items, an author's
// libraryItems), less the book itself; nothing when it fails, as a shelf is extra.
async function shelfOf(store: Store, path: string, except: string): Promise<Book[]> {
  try {
    const [body, progress] = await Promise.all([api(store, path) as Promise<{ results?: Item[]; libraryItems?: Item[] }>, progressMap(store)]);
    return (body.results ?? body.libraryItems ?? []).filter((x) => x.id !== except).slice(0, 12).map((x) => book(store, x, progress));
  } catch (e) {
    if ((e as { reason?: string }).reason === 'signed-out') throw e;
    return [];
  }
}

// The view's sort words, as ABS's `sort` keys (libraryItemsBookFilters.getSortOrder) and direction.
const SORTS: Record<string, [string, boolean]> = {
  title: ['media.metadata.title', false],
  author: ['media.metadata.authorName', false],
  added: ['addedAt', true],
  progress: ['progress', true],
};
// libraryFilters.decode reads a filter's value as base64: `progress.` + one of these.
const FILTERS: Record<string, string> = { 'in-progress': 'aW4tcHJvZ3Jlc3M=', finished: 'ZmluaXNoZWQ=', 'not-started': 'bm90LXN0YXJ0ZWQ=' };
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return out;
}
function sortLocally(books: Book[], sort: string): Book[] {
  const key = (b: Book) => (sort === 'author' ? b.author.toLowerCase() : sort === 'progress' ? -b.progress : b.title.toLowerCase());
  return [...books].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

type AuthorBody = { id: string; name?: string; description?: string | null; imagePath?: string | null; numBooks?: number };
type SeriesBody = { id: string; name?: string; books?: Item[] };
type CollectionBody = { id: string; name?: string; description?: string | null; books?: Item[] };
type PlaylistBody = { id: string; name?: string; description?: string | null; items?: { libraryItemId?: string; episodeId?: string; libraryItem?: Item }[] };
const bookItems = (p: PlaylistBody): Item[] => (p.items ?? []).filter((x) => !x.episodeId && x.libraryItem).map((x) => x.libraryItem!);
// An author's photo needs no auth (Auth.js `ignorePatterns`); one without a photo has no URL.
const authorImage = (store: Store, a: AuthorBody) => (a.imagePath ? `${store.get('abs-server') ?? ''}/api/authors/${encodeURIComponent(a.id)}/image` : '');
const authorCard = (store: Store, a: AuthorBody) => ({ id: a.id, name: str(a.name), image: authorImage(store, a), count: num(a.numBooks) });
const seriesCard = (store: Store, x: SeriesBody) => ({
  id: x.id, name: str(x.name), count: (x.books ?? []).length, covers: (x.books ?? []).slice(0, 3).map((b) => coverUrl(store, b.id)),
});
const sequenceOf = (i: Item) => {
  const s = (i.media.metadata as { series?: { sequence?: string } | { sequence?: string }[] }).series;
  return str(Array.isArray(s) ? s[0]?.sequence : s?.sequence);
};

function book(store: Store, i: Item, progress: Map<string, Progress>): Book {
  const m = i.media.metadata, p = progress.get(i.id);
  return {
    id: i.id,
    title: str(m.title) || 'Untitled',
    author: str(m.authorName) || names(m.authors),
    cover: coverUrl(store, i.id),
    duration: num(i.media.duration),
    progress: p ? (p.isFinished ? 1 : num(p.progress)) : 0,
    // A minified item names its series as `seriesName` ("Dune Chronicles #1"), an expanded one as `series`.
    series: str(m.seriesName).replace(/ #[^#]*$/, '') || (Array.isArray(m.series) ? str(m.series[0]?.name) : ''),
  };
}
const names = (v: unknown) => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : str(x?.name))).filter(Boolean).join(', ') : '');

const chapters = (raw: unknown): Chapter[] =>
  Array.isArray(raw) ? raw.map((c, i) => ({ id: i, title: str(c.title) || `Chapter ${i + 1}`, start: num(c.start), end: num(c.end) })) : [];

const sources: Record<string, Src> = {
  session: (_args, store) => {
    const s = signedIn(store);
    // `ended`: the server refused a refresh, so the form says why it is back.
    return { signedIn: s != null, server: s?.server ?? store.get('abs-server') ?? '', username: s?.username ?? '', ended: s == null && store.get('abs-ended') === '1' };
  },

  login: async ([rawServer, username, password], store): Promise<Reply> => {
    const server = normalizeServer(rawServer);
    if (!server) return refused('Enter the server’s address, like http://192.168.1.10:13378.');
    if (!username.trim()) return refused('Enter your username.');
    let res: Response;
    try {
      res = await fetch(`${server}/login`, {
        method: 'POST',
                // Asks for the refresh token in the reply rather than a cookie, as ABS's mobile app does.
        headers: { 'content-type': 'application/json', 'x-return-tokens': 'true' },
        body: JSON.stringify({ username: username.trim(), password }),
      } as RequestInit);
    } catch (e) {
      if ((e as { code?: string }).code === 'bake') throw e;
      return refused(`Can’t reach ${server}. Check the address and that the server is running.`);
    }
    if (res.status === 401) return refused('That username and password didn’t work.');
    if (!res.ok) return refused(`The server answered ${res.status}.`);
    const body = (await res.json().catch(() => null)) as { user?: Tokens } | null;
    // 2.26+ answers `accessToken` (and `refreshToken`, asked for above); older servers `token`.
    const token = accessOf(body?.user);
    if (!token) return refused('That doesn’t look like an Audiobookshelf server.');
    store.set('abs-server', server);
    store.set('abs-token', token);
    if (body?.user?.refreshToken) store.set('abs-refresh', body.user.refreshToken);
    else store.forget('abs-refresh');
    store.set('abs-user', body?.user?.username ?? username.trim());
    store.forget('abs-ended');
    return ok;
  },

  logout: async (_args, store): Promise<Reply> => {
    // ABS ends the session the refresh token names (`x-refresh-token`); sign out here whatever it says.
    const s = signedIn(store);
    if (s) {
      const headers: Record<string, string> = { authorization: `Bearer ${s.token}` };
      if (s.refresh) headers['x-refresh-token'] = s.refresh;
      await fetch(`${s.server}/logout`, { method: 'POST', headers } as RequestInit).catch(() => undefined);
    }
    forgetSignIn(store, false);
    return ok;
  },

  // A refresh the player asks for when its audio stops loading (an access token that expired
  // mid-book). A legacy token never expires, so there is nothing to renew.
  renewToken: async (_args, store): Promise<Reply> => {
    const s = signedIn(store);
    if (!s) return refused('signed-out');
    if (!s.refresh) return ok;
    try {
      await refreshAccess(store);
      return ok;
    } catch (e) {
      return refused((e as { reason?: string }).reason === 'signed-out' ? 'signed-out' : (e as Error).message);
    }
  },

  // The audio URLs for a session's tracks, with the access token held now (`gen` is the player's
  // count of renewals, so a renewal asks again). A downloaded track is a file under the downloads
  // folder and plays from disk as it is; only server paths (which also start with "/") get the
  // server and token.
  trackUrls: ([paths], store, storage) =>
    (paths as string[]).map((p) =>
      /^(https?|app|file):/.test(p) || p.startsWith(`${storage.files.root}/`) ? p : withToken(store, p),
    ),

  // Downloads: what is kept, and each step of fetching it (offline.ts).
  downloads: async (_args, _store, storage) => Object.values(await offline.index(storage)).map((e) => downloadInfo(storage, e)),
  startDownload: async ([id], store, storage): Promise<Reply> => {
    try {
      await offline.plan(storage, authedFor(store), signedFor(store), () => refreshAccess(store), id);
      return ok;
    } catch (e) {
      return refused((e as Error).message);
    }
  },
  downloadNext: async ([id], store, storage) => {
    try {
      return { ok: true, error: '', finished: (await offline.step(storage, signedFor(store), () => refreshAccess(store), id)).finished };
    } catch (e) {
      return { ok: false, error: (e as Error).message, finished: false };
    }
  },
  removeDownload: async ([id], _store, storage): Promise<Reply> => {
    await offline.remove(storage, id);
    return ok;
  },
  nextDownload: async (_args, _store, storage) => offline.nextUp(storage),
  pauseDownload: async ([id], _store, storage): Promise<Reply> => {
    await offline.pause(storage, id);
    return ok;
  },
  resumeDownload: async ([id], _store, storage): Promise<Reply> => {
    await offline.resume(storage, id);
    return ok;
  },
  clearFinishedDownloads: async (_args, _store, storage): Promise<Reply> => {
    await offline.clearFinished(storage);
    return ok;
  },
  pendingSync: async (_args, _store, storage) => ({ count: await offline.queued(storage) }),
  flushProgress: async (_args, store, storage) => ({ count: signedIn(store) ? await offline.flush(storage, authedFor(store)) : await offline.queued(storage) }),


  libraries: async ([server], store) => {
    if (!server) return [];
    const body = (await api(store, '/api/libraries')) as { libraries?: { id: string; name: string; mediaType?: string; icon?: string }[] };
    return (body.libraries ?? []).map((l) => ({ id: l.id, name: l.name, icon: str(l.icon) }));
  },

  // LibraryController.getLibraryItems: `sort`, `desc`, `filter` (group.<base64 value>, as
  // libraryFilters.decode reads it), `limit` and `page`; `total` counts what the filter keeps.
  // Downloaded is the app's own filter, answered from what is kept, with no network.
  libraryItems: async ([server, libraryId, sort, filter, limit, page = 0], store, storage) => {
    if (!server || !libraryId) return { total: 0, books: [] };
    if (filter === 'downloaded') {
      const kept = Object.values(await offline.index(storage)).filter((e) => e.libraryId === libraryId && e.state === 'done');
      const books = kept.map((e) => ({ id: e.id, title: e.title, author: e.author, cover: e.cover, duration: e.duration, progress: e.duration ? Math.min(1, e.position / e.duration) : 0, series: '' }));
      return { total: books.length, books: sortLocally(books, sort).slice(page * limit, page * limit + limit) };
    }
    const [key, desc] = SORTS[sort] ?? SORTS.title;
    const query = new URLSearchParams({ sort: key, desc: desc ? '1' : '0', limit: String(limit), page: String(page), minified: '1' });
    if (FILTERS[filter]) query.set('filter', `progress.${FILTERS[filter]}`);
    const [body, progress] = await Promise.all([
      api(store, `/api/libraries/${encodeURIComponent(libraryId)}/items?${query}`) as Promise<{ results?: Item[]; total?: number }>,
      progressMap(store),
    ]);
    const books = (body.results ?? []).map((i) => book(store, i, progress));
    return { total: num(body.total) || books.length, books };
  },

  // GET /api/libraries/:id/personalized (LibraryItem.getPersonalizedShelves): the home page's
  // shelves, each `{ id, label, type: book | series | authors | …, entities }`. Podcast and
  // ebook shelves have no place in an audiobook player, so only those three kinds are kept.
  home: async ([server, libraryId], store) => {
    if (!server || !libraryId) return { shelves: [] };
    const [shelves, progress] = await Promise.all([
      api(store, `/api/libraries/${encodeURIComponent(libraryId)}/personalized?limit=12`) as Promise<{ id: string; label?: string; type: string; entities?: unknown[] }[]>,
      progressMap(store),
    ]);
    return {
      shelves: (Array.isArray(shelves) ? shelves : [])
        .filter((sh) => (sh.type === 'book' || sh.type === 'series' || sh.type === 'authors') && sh.entities?.length && !sh.id.includes('reading'))
        .map((sh) => ({
          id: sh.id, label: str(sh.label) || sh.id, kind: sh.type,
          books: sh.type === 'book' ? (sh.entities as Item[]).map((i) => book(store, i, progress)) : [],
          series: sh.type === 'series' ? (sh.entities as SeriesBody[]).map((x) => seriesCard(store, x)) : [],
          authors: sh.type === 'authors' ? (sh.entities as AuthorBody[]).map((a) => authorCard(store, a)) : [],
        })),
    };
  },

  // A book's context menu. Mark as Finished: PATCH /api/me/progress/:id with `isFinished`
  // (MeController.createUpdateMediaProgress). Show in Series: the expanded item's first series.
  markFinished: async ([id, finished], store): Promise<Reply> => {
    try {
      await tell(store, `/api/me/progress/${encodeURIComponent(id)}`, finished ? { isFinished: true } : { isFinished: false, currentTime: 0, progress: 0 }, 'PATCH');
      return ok;
    } catch (e) {
      return refused((e as Error).message);
    }
  },
  findSeries: async ([id], store) => {
    const i = (await api(store, `/api/items/${encodeURIComponent(id)}?expanded=1`)) as Item;
    const series = (i.media.metadata as { series?: { id?: string; name?: string }[] }).series;
    return { id: str(series?.[0]?.id), name: str(series?.[0]?.name) };
  },

  // GET /api/libraries/:id/authors: `{ authors: [Author + numBooks] }` without paging.
  authors: async ([server, libraryId], store) => {
    if (!server || !libraryId) return [];
    const body = (await api(store, `/api/libraries/${encodeURIComponent(libraryId)}/authors?sort=name`)) as { authors?: AuthorBody[]; results?: AuthorBody[] };
    return (body.authors ?? body.results ?? []).map((a) => authorCard(store, a)).sort((a, b) => a.name.localeCompare(b.name));
  },

  // GET /api/authors/:id?include=items,series (AuthorController.findOne): the author, their
  // books, and those books grouped into series in order.
  author: async ([server, id], store) => {
    const empty = { id: '', name: '', image: '', description: '', books: [], series: [] };
    if (!server || !id) return empty;
    const [a, progress] = await Promise.all([
      api(store, `/api/authors/${encodeURIComponent(id)}?include=items,series`) as Promise<AuthorBody & { libraryItems?: Item[]; series?: { id: string; name: string; items?: Item[] }[] }>,
      progressMap(store),
    ]);
    return {
      id: a.id, name: str(a.name), image: authorImage(store, a), description: htmlToText(str(a.description)),
      books: (a.libraryItems ?? []).map((i) => book(store, i, progress)),
      series: (a.series ?? []).map((x) => seriesCard(store, { id: x.id, name: x.name, books: x.items })),
    };
  },

  // GET /api/libraries/:id/series: `{ results: [series + books], total }`.
  // `limit` 0 asks for every series; else page `page` of `limit` (LibraryController.getAllSeriesForLibrary
  // pages as the items do). A server that ignores the page answers everything, and `total` says so.
  seriesList: async ([server, libraryId, limit = 0, page = 0], store) => {
    if (!server || !libraryId) return { total: 0, cards: [] };
    const body = (await api(store, `/api/libraries/${encodeURIComponent(libraryId)}/series?sort=name&limit=${limit}&page=${page}`)) as { results?: SeriesBody[]; total?: number };
    const cards = (body.results ?? []).map((x) => seriesCard(store, x));
    return { total: Math.max(num(body.total), cards.length), cards };
  },

  // A series in order: its name (GET /api/libraries/:id/series/:seriesId), and its books, the
  // library's items filtered to the series and sorted by sequence, as ABS's series page asks.
  series: async ([server, libraryId, id], store) => {
    if (!server || !libraryId || !id) return { id: '', name: '', entries: [] };
    const filter = `series.${encodeURIComponent(base64(id))}`;
    const [s, body, progress] = await Promise.all([
      api(store, `/api/libraries/${encodeURIComponent(libraryId)}/series/${encodeURIComponent(id)}`) as Promise<{ id: string; name?: string }>,
      api(store, `/api/libraries/${encodeURIComponent(libraryId)}/items?filter=${filter}&sort=sequence&minified=1`) as Promise<{ results?: Item[] }>,
      progressMap(store),
    ]);
    return {
      id: s.id, name: str(s.name),
      entries: (body.results ?? []).map((i, at) => ({ sequence: sequenceOf(i) || String(at + 1), book: book(store, i, progress) })),
    };
  },

  // GET /api/libraries/:id/collections and GET /api/collections/:id: `{ id, name, description, books }`.
  // Paged as the series are (LibraryController.getCollectionsForLibrary takes `limit` and `page`).
  collections: async ([server, libraryId, limit = 0, page = 0], store) => {
    if (!server || !libraryId) return { total: 0, cards: [] };
    const body = (await api(store, `/api/libraries/${encodeURIComponent(libraryId)}/collections?limit=${limit}&page=${page}`)) as { results?: CollectionBody[]; total?: number };
    const cards = (body.results ?? []).map((c) => ({ id: c.id, name: str(c.name), count: (c.books ?? []).length, covers: (c.books ?? []).slice(0, 3).map((b) => coverUrl(store, b.id)) }));
    return { total: Math.max(num(body.total), cards.length), cards };
  },
  collection: async ([server, id], store) => {
    if (!server || !id) return { id: '', name: '', description: '', books: [] };
    const [c, progress] = await Promise.all([api(store, `/api/collections/${encodeURIComponent(id)}`) as Promise<CollectionBody>, progressMap(store)]);
    return { id: c.id, name: str(c.name), description: str(c.description), books: (c.books ?? []).map((i) => book(store, i, progress)) };
  },

  // GET /api/playlists (PlaylistController.findAllForUser): the user's playlists across the
  // libraries they can reach, each Playlist.toOldJSONExpanded. A book item is `{ libraryItemId,
  // libraryItem }`; a podcast episode has an `episodeId` too, and has no place in a book player.
  playlists: async ([server], store) => {
    if (!server) return [];
    const body = (await api(store, '/api/playlists')) as { playlists?: PlaylistBody[] };
    return (body.playlists ?? []).map((p) => {
      const books = bookItems(p);
      return { id: p.id, name: str(p.name), count: books.length, covers: books.slice(0, 3).map((i) => coverUrl(store, i.id)) };
    });
  },
  // GET /api/playlists/:id: `{ id, name, description, books }`, as a collection's page reads.
  playlist: async ([server, id], store) => {
    if (!server || !id) return { id: '', name: '', description: '', books: [] };
    const [p, progress] = await Promise.all([api(store, `/api/playlists/${encodeURIComponent(id)}`) as Promise<PlaylistBody>, progressMap(store)]);
    return { id: p.id, name: str(p.name), description: str(p.description), books: bookItems(p).map((i) => book(store, i, progress)) };
  },

  // GET /api/libraries/:id/search (LibraryController.search → libraryItemsBookFilters.search):
  // `{ book: [{ libraryItem }], authors, series, narrators, tags, genres }`, each libraryItem
  // expanded, so its metadata names `authors` rather than `authorName`.
  search: async ([server, libraryId, query], store) => {
    const q = query.trim();
    if (!server || !libraryId || !q) return { query: q, books: [], authors: [] };
    const [body, progress] = await Promise.all([
      api(store, `/api/libraries/${encodeURIComponent(libraryId)}/search?q=${encodeURIComponent(q)}&limit=24`) as Promise<{
        book?: { libraryItem: Item }[]; authors?: { id: string; name: string }[];
      }>,
      progressMap(store),
    ]);
    const books = (body.book ?? []).map((m) => {
      const b = book(store, m.libraryItem, progress);
      const authors = m.libraryItem.media.metadata.authors;
      return b.author || !Array.isArray(authors) ? b : { ...b, author: authors.map((x) => str(x?.name)).filter(Boolean).join(', ') };
    });
    return { query: q, books, authors: (body.authors ?? []).map((x) => ({ id: str(x.id), name: str(x.name) })) };
  },

  // GET /api/items/:id?expanded=1&include=progress: the book (Book.oldMetadataToJSONExpanded's
  // metadata, its chapters, the item's size) and where the listener is. Then, beside it, the
  // rest of its series (the library's items with filter=series.<base64 id>, by sequence) and the
  // author's other books (GET /api/authors/:id?include=items), for the page's shelves.
  itemDetail: async ([server, id], store, storage) => {
    const empty = {
      id: '', title: '', subtitle: '', author: '', authorId: '', narrator: '', description: '', cover: '', duration: 0, progress: 0,
      currentTime: 0, chapters: [], seriesId: '', seriesName: '', seriesSequence: '', genres: [], publishedYear: '', publisher: '',
      language: '', isbn: '', asin: '', size: 0, moreInSeries: [], moreByAuthor: [],
    };
    if (!server || !id) return empty;
    // A downloaded book opens with no network, from what was kept with it.
    const kept = (await offline.index(storage))[id];
    let fetched: unknown;
    try {
      fetched = await api(store, `/api/items/${encodeURIComponent(id)}?expanded=1&include=progress`);
    } catch (e) {
      if (!kept || kept.state !== 'done' || (e as { reason?: string }).reason === 'signed-out') throw e;
      return { ...empty, id, title: kept.title, author: kept.author, narrator: kept.narrator, description: htmlToText(kept.description), cover: kept.cover,
        duration: kept.duration, progress: kept.duration ? kept.position / kept.duration : 0, currentTime: kept.position, chapters: kept.chapters,
        size: kept.tracks.reduce((s, t) => s + t.bytes, 0) };
    }
    const i = fetched as Item & {
      libraryId?: string; size?: number;
      media: { chapters?: unknown[] };
      userMediaProgress?: Progress | null;
    };
    const m = i.media.metadata as Record<string, unknown> & { authors?: { id?: string; name?: string }[]; series?: { id?: string; name?: string; sequence?: string }[]; genres?: unknown[] };
    const p = i.userMediaProgress;
    const author = m.authors?.[0], series = m.series?.[0];
    const [moreInSeries, moreByAuthor] = await Promise.all([
      series?.id && i.libraryId ? shelfOf(store, `/api/libraries/${encodeURIComponent(i.libraryId)}/items?filter=series.${encodeURIComponent(base64(series.id))}&sort=sequence&minified=1`, id) : [],
      author?.id ? shelfOf(store, `/api/authors/${encodeURIComponent(author.id)}?include=items`, id) : [],
    ]);
    return {
      id: i.id,
      title: str(m.title) || 'Untitled',
      subtitle: str(m.subtitle),
      author: names(m.authors) || str(m.authorName),
      authorId: str(author?.id),
      narrator: names(m.narrators) || str(m.narratorName),
      description: htmlToText(str(m.description)),
      cover: coverUrl(store, i.id),
      duration: num(i.media.duration),
      progress: p ? (p.isFinished ? 1 : num(p.progress)) : 0,
      currentTime: p ? num(p.currentTime) : 0,
      chapters: chapters(i.media.chapters),
      seriesId: str(series?.id),
      seriesName: str(series?.name),
      seriesSequence: str(series?.sequence),
      genres: (m.genres ?? []).map(str).filter(Boolean),
      publishedYear: str(m.publishedYear),
      publisher: str(m.publisher),
      language: str(m.language),
      isbn: str(m.isbn),
      asin: str(m.asin),
      size: num(i.size),
      // The rest of the author's books leave out what is already on the series shelf.
      moreInSeries,
      moreByAuthor: moreByAuthor.filter((b) => !moreInSeries.some((x) => x.id === b.id)),
    };
  },

  startPlayback: async ([id], store, storage) => {
    // A downloaded book plays from its files, with no session on the server: its progress is
    // queued and sent as the server allows (syncSession below).
    const kept = (await offline.index(storage))[id];
    if (kept?.state === 'done') {
      let at = kept.position;
      try {
        const p = (await api(store, `/api/me/progress/${encodeURIComponent(id)}`)) as Progress | null;
        if (p) offline.sawPlace(id, num(p.currentTime));
        if (p && num(p.currentTime) > at) at = num(p.currentTime);
      } catch {}
      return {
        id: `local:${id}`, itemId: id, title: kept.title, author: kept.author, cover: kept.cover, duration: kept.duration,
        currentTime: at, chapters: kept.chapters,
        tracks: kept.tracks.map((t, i) => ({ index: i, startOffset: t.startOffset, duration: t.duration, path: t.file })),
      };
    }
    const s = (await api(store, `/api/items/${encodeURIComponent(id)}/play`, {
      method: 'POST',
      body: JSON.stringify({
        deviceInfo: { clientName: 'Audio Nook', deviceId: deviceId(store) },
        supportedMimeTypes: ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/x-m4a', 'audio/wav', 'audio/flac'],
        mediaPlayer: 'audio-nook',
        forceDirectPlay: true,
      }),
    })) as {
      id: string; libraryItemId: string; displayTitle?: string; displayAuthor?: string; duration?: number; currentTime?: number;
      chapters?: unknown[]; audioTracks?: { startOffset?: number; duration?: number; contentUrl: string }[];
    };
    offline.sawPlace(s.libraryItemId, num(s.currentTime));
    return {
      id: s.id,
      itemId: s.libraryItemId,
      title: str(s.displayTitle),
      author: str(s.displayAuthor),
      cover: coverUrl(store, s.libraryItemId),
      duration: num(s.duration),
      currentTime: num(s.currentTime),
      chapters: chapters(s.chapters),
      tracks: (s.audioTracks ?? []).map((t, i) => ({
        index: i,
        startOffset: num(t.startOffset),
        duration: num(t.duration),
        path: t.contentUrl,
      })),
    };
  },

  // Where the server has this book now, which another device may have moved; 0 when it can't say.
  serverPlace: async ([id], store) => {
    try {
      const p = (await api(store, `/api/me/progress/${encodeURIComponent(id)}`)) as Progress | null;
      if (p) offline.sawPlace(id, num(p.currentTime));
      return { itemId: id, currentTime: num(p?.currentTime) };
    } catch {
      return { itemId: id, currentTime: 0 };
    }
  },

  // `now`: the date in Unix milliseconds, from the view (a data source has no clock of its own).
  // What NookAudio needs to keep the place if the app quits now (setQuitPlace's JSON).
  quitPlace: ([sessionId, itemId, position, timeListened, duration], store, storage) => {
    const s = signedIn(store);
    const local = (sessionId as string).startsWith('local:');
    return JSON.stringify({
      file: storage.files.quitFile, sessionId: local ? '' : sessionId, itemId, local, position, timeListened, duration,
      server: s?.server ?? '', token: s?.token ?? '',
    });
  },
  // The place NookAudio kept when the app last quit without sending it: queued now (and a
  // downloaded book's kept beside it), so it reaches the server as soon as it answers.
  recoverQuitPlace: async (_args, store, storage): Promise<{ itemId: string; currentTime: number } | null> => {
    const raw = storage.files.takeText(storage.files.quitFile);
    if (!raw) return null;
    let p: { libraryItemId?: string; currentTime?: number; duration?: number; at?: number; local?: boolean };
    try { p = JSON.parse(raw); } catch { return null; }
    const id = str(p.libraryItemId), at = num(p.currentTime);
    if (!id) return null;
    if (p.local) await offline.remember(storage, id, at);
    await queueProgress(store, storage, id, at, num(p.duration), num(p.at) || Date.now(), false);
    return { itemId: id, currentTime: at };
  },
  syncSession: async ([sessionId, itemId, currentTime, timeListened, duration, now], store, storage): Promise<Reply> =>
    sessionId.startsWith('local:') ? keepLocal(store, storage, sessionId.slice(6), currentTime, duration, now) : tellSession(store, storage, 'sync', sessionId, itemId, currentTime, timeListened, duration, now),

  closeSession: async ([sessionId, itemId, currentTime, timeListened, duration, now], store, storage): Promise<Reply> =>
    sessionId.startsWith('local:') ? keepLocal(store, storage, sessionId.slice(6), currentTime, duration, now) : tellSession(store, storage, 'close', sessionId, itemId, currentTime, timeListened, duration, now),
};

// This install's name to the server. ABS closes a device's open session when the same device
// starts another, so two installs sharing one id would end each other's sessions.
function deviceId(store: Store): string {
  let id = store.get('abs-device');
  if (!id) {
    id = `audio-nook-${uuid()}`;
    store.set('abs-device', id);
  }
  return id;
}

// A streamed book's place, told to its session. A session the server no longer has (it keeps
// them in memory, so a restart forgets them all: a 404) or can't be reached must not lose the
// place: it is queued as plain progress, sent now if the server answers and again until it does.
async function tellSession(store: Store, storage: Storage, verb: 'sync' | 'close', sessionId: string, itemId: string, currentTime: number, timeListened: number, duration: number, now: number): Promise<Reply> {
  try {
    await tell(store, `/api/session/${encodeURIComponent(sessionId)}/${verb}`, { currentTime, timeListened, duration });
  } catch (e) {
    if (!itemId) return refused((e as Error).message);
    await queueProgress(store, storage, itemId, currentTime, duration, now);
    return ok;
  }
  // The server has this place now: an older one still waiting would only move it back.
  offline.sawPlace(itemId, currentTime);
  await offline.unqueue(storage, itemId).catch(() => undefined);
  return ok;
}

const queueProgress = (store: Store, storage: Storage, id: string, currentTime: number, duration: number, now: number, fresh = true) => {
  const progress = duration ? Math.min(1, currentTime / duration) : 0;
  return offline.queue(storage, authedFor(store), { libraryItemId: id, currentTime, duration, progress, isFinished: progress >= 0.999, at: Math.round(now) }, fresh);
};

// A downloaded book's place: kept beside it, and queued for the server.
async function keepLocal(store: Store, storage: Storage, id: string, currentTime: number, duration: number, now: number): Promise<Reply> {
  await offline.remember(storage, id, currentTime);
  await queueProgress(store, storage, id, currentTime, duration, now);
  return ok;
}

function downloadInfo(storage: Storage, e: offline.Entry): DownloadInfo {
  const total = e.tracks.reduce((sum, t) => sum + t.size, 0);
  const got = e.state === 'done' ? e.tracks.reduce((sum, t) => sum + t.bytes, 0) : offline.received(storage, e);
  return {
    id: e.id, title: e.title, author: e.author, cover: e.cover, duration: e.duration, state: e.state, error: e.error,
    tracksDone: e.tracks.filter((t) => t.done).length, tracksTotal: e.tracks.length,
    // By bytes when the sizes are known, else by tracks.
    progress: e.state === 'done' ? 1 : total ? Math.min(1, got / total) : e.tracks.filter((t) => t.done).length / Math.max(1, e.tracks.length),
    listened: e.duration ? Math.min(1, e.position / e.duration) : 0,
    bytes: e.tracks.reduce((sum, t) => sum + t.bytes, 0),
    received: got, total: Math.max(total, got),
    addedAt: e.addedAt ?? 0, finishedAt: e.finishedAt ?? 0, cleared: !!e.cleared,
  };
}

// Hermes has no `crypto.randomUUID`; a device id only needs to be unique, not secret.
function uuid(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Every source as a typed method, bound to one store and storage. */
export function createAbs(store: Store, storage: Storage) {
  const call = <T>(name: string, ...args: unknown[]): Promise<T> => Promise.resolve(sources[name](args, store, storage) as T);
  return {
    session: () => sources.session([], store, storage) as Session,
    login: (server: string, username: string, password: string) => call<Reply>('login', server, username, password),
    logout: () => call<Reply>('logout'),
    renewToken: () => call<Reply>('renewToken'),
    trackUrls: (paths: string[]) => sources.trackUrls([paths], store, storage) as string[],
    downloads: () => call<DownloadInfo[]>('downloads'),
    startDownload: (id: string) => call<Reply>('startDownload', id),
    downloadNext: (id: string) => call<Reply & { finished: boolean }>('downloadNext', id),
    removeDownload: (id: string) => call<Reply>('removeDownload', id),
    nextDownload: () => call<string>('nextDownload'),
    pauseDownload: (id: string) => call<Reply>('pauseDownload', id),
    resumeDownload: (id: string) => call<Reply>('resumeDownload', id),
    clearFinishedDownloads: () => call<Reply>('clearFinishedDownloads'),
    pendingSync: () => call<{ count: number }>('pendingSync'),
    /** Told how many places wait to be sent whenever that changes. */
    onQueueChange: (f: (count: number) => void) => offline.onQueueChange(f),
    flushProgress: () => call<{ count: number }>('flushProgress'),
    libraries: (server: string) => call<Library[]>('libraries', server),
    libraryItems: (server: string, libraryId: string, sort: string, filter: string, limit: number, page = 0) => call<BookPage>('libraryItems', server, libraryId, sort, filter, limit, page),
    home: (server: string, libraryId: string) => call<Home>('home', server, libraryId),
    markFinished: (id: string, finished: boolean) => call<Reply>('markFinished', id, finished),
    findSeries: (id: string) => call<{ id: string; name: string }>('findSeries', id),
    authors: (server: string, libraryId: string) => call<AuthorCard[]>('authors', server, libraryId),
    author: (server: string, id: string) => call<AuthorPage>('author', server, id),
    seriesList: (server: string, libraryId: string, limit = 0, page = 0) => call<GroupPage>('seriesList', server, libraryId, limit, page),
    series: (server: string, libraryId: string, id: string) => call<SeriesPage>('series', server, libraryId, id),
    collections: (server: string, libraryId: string, limit = 0, page = 0) => call<GroupPage>('collections', server, libraryId, limit, page),
    collection: (server: string, id: string) => call<CollectionPage>('collection', server, id),
    playlists: (server: string) => call<GroupCard[]>('playlists', server),
    playlist: (server: string, id: string) => call<CollectionPage>('playlist', server, id),
    search: (server: string, libraryId: string, query: string) => call<SearchResults>('search', server, libraryId, query),
    itemDetail: (server: string, id: string) => call<Detail>('itemDetail', server, id),
    startPlayback: (id: string) => call<PlaySession>('startPlayback', id),
    serverPlace: (id: string) => call<{ itemId: string; currentTime: number }>('serverPlace', id),
    quitPlace: (sessionId: string, itemId: string, position: number, timeListened: number, duration: number) =>
      sources.quitPlace([sessionId, itemId, position, timeListened, duration], store, storage) as string,
    recoverQuitPlace: () => call<{ itemId: string; currentTime: number } | null>('recoverQuitPlace'),
    syncSession: (sessionId: string, itemId: string, currentTime: number, timeListened: number, duration: number, now: number) =>
      call<Reply>('syncSession', sessionId, itemId, currentTime, timeListened, duration, now),
    closeSession: (sessionId: string, itemId: string, currentTime: number, timeListened: number, duration: number, now: number) =>
      call<Reply>('closeSession', sessionId, itemId, currentTime, timeListened, duration, now),
  };
}
export type Abs = ReturnType<typeof createAbs>;
