// The data layer against the mock Audiobookshelf server (../app/mock), with the Keychain, MMKV
// and NookAudio's file calls swapped for memory and Bun's fetch. Runs with `bun test`.
import { afterAll, beforeAll, expect, test } from 'bun:test'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createAbs } from '../src/data/abs'
import { memoryKv, memoryStore, type Files } from '../src/data/types'

const PORT = 13399
const SERVER = `http://127.0.0.1:${PORT}`
let mock: ReturnType<typeof Bun.spawn>
const root = mkdtempSync(join(tmpdir(), 'nook-test-'))

// NookAudio's downloads, done with fetch: streamed to a .part file so a pause can keep what came,
// and resumed with a Range request, as URLSession's resume data does.
type Running = { abort: AbortController; received: number; expected: number; url: string; part: string }
const running = new Map<string, Running>()
const files: Files = {
  root,
  async download(job, url, headers, to, resumeFrom) {
    let from = 0, part = `${to}.part`
    if (resumeFrom && existsSync(resumeFrom)) {
      const saved = JSON.parse(readFileSync(resumeFrom, 'utf8')) as { part: string; received: number }
      rmSync(resumeFrom)
      if (existsSync(saved.part)) { from = saved.received; part = saved.part }
    }
    const abort = new AbortController()
    const res = await fetch(url, { headers: from ? { ...headers, range: `bytes=${from}-` } : headers, signal: abort.signal })
    if (!res.ok) return { status: res.status, bytes: 0 }
    mkdirSync(dirname(to), { recursive: true })
    if (!from) writeFileSync(part, new Uint8Array())
    const run: Running = { abort, received: from, expected: from + Number(res.headers.get('content-length') ?? 0), url, part }
    running.set(job, run)
    try {
      for await (const chunk of res.body!) {
        appendFileSync(part, chunk)
        run.received += chunk.length
      }
    } finally {
      running.delete(job)
    }
    renameSync(part, to)
    return { status: res.status, bytes: statSync(to).size }
  },
  cancel(job) { running.get(job)?.abort.abort() },
  async pause(job, resumeTo) {
    const run = running.get(job)
    if (!run) return false
    run.abort.abort()
    writeFileSync(resumeTo, JSON.stringify({ part: run.part, received: run.received }))
    return true
  },
  progress(job) {
    const run = running.get(job)
    return { received: run?.received ?? 0, expected: run?.expected ?? 0 }
  },
  async remove(path) { rmSync(path, { recursive: true, force: true }) },
}

const abs = createAbs(memoryStore(), { kv: memoryKv(), files })

beforeAll(async () => {
  // 120 extra books so the library pages; audio at 1 MB/s so a download can be caught mid-way.
  mock = Bun.spawn(['bun', join(import.meta.dir, 'mock.ts')], {
    env: { ...process.env, PORT: String(PORT), MOCK_EXTRA_BOOKS: '120', MOCK_THROTTLE_KBPS: '1024', MOCK_TRACK_SECONDS: '120' },
    stdout: 'ignore', stderr: 'ignore',
  })
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${SERVER}/ping`)).ok) return } catch {}
    await Bun.sleep(100)
  }
  throw new Error('mock server did not start')
})
afterAll(() => {
  mock.kill()
  rmSync(root, { recursive: true, force: true })
})

test('a wrong password is refused, the right one signs in', async () => {
  expect((await abs.login(SERVER, 'reader', 'nope')).ok).toBe(false)
  const r = await abs.login(SERVER, 'reader', 'listen')
  expect(r).toEqual({ ok: true, error: '' })
  expect(abs.session()).toMatchObject({ signedIn: true, server: SERVER, username: 'reader' })
})

test('libraries, books, sort and filter', async () => {
  const libs = await abs.libraries(SERVER)
  expect(libs.map((l) => l.name)).toEqual(['Audiobooks', 'Kids', 'Archive'])
  const page = await abs.libraryItems(SERVER, 'lib_books', 'title', 'all', 24)
  expect(page.total).toBe(124)
  expect(page.books.map((b) => b.title).slice(0, 2)).toEqual(['Dune', 'Dune Messiah'])
  const started = await abs.libraryItems(SERVER, 'lib_books', 'title', 'in-progress', 24)
  expect(started.books.map((b) => b.id)).toEqual(['li_dune'])
})

test('the library pages: each page follows the last, with no repeats, and stops at the total', async () => {
  const seen: string[] = []
  let total = Infinity
  for (let page = 0; seen.length < total; page++) {
    const got = await abs.libraryItems(SERVER, 'lib_books', 'added', 'all', 50, page)
    total = got.total
    if (!got.books.length) break
    seen.push(...got.books.map((b) => b.id))
  }
  expect(seen).toHaveLength(124)
  expect(new Set(seen).size).toBe(124)
  // Past the end: nothing more.
  expect((await abs.libraryItems(SERVER, 'lib_books', 'added', 'all', 50, 3)).books).toHaveLength(0)
  // A filter pages over what it keeps, and a sort changes the first page.
  const started = await abs.libraryItems(SERVER, 'lib_books', 'title', 'in-progress', 50, 0)
  expect(started.total).toBe(started.books.length)
  const byTitle = await abs.libraryItems(SERVER, 'lib_books', 'title', 'all', 50, 0)
  expect(byTitle.books[0].id).not.toBe(seen[0])
  // Series and collections answer a page too.
  const series = await abs.seriesList(SERVER, 'lib_books', 50, 0)
  expect(series.cards.length).toBeGreaterThan(0)
  expect(series.total).toBeGreaterThanOrEqual(series.cards.length)
  expect((await abs.collections(SERVER, 'lib_books', 50, 0)).cards.map((c) => c.id)).toContain('co_scifi')
})

test('home shelves, detail, search and groups', async () => {
  const home = await abs.home(SERVER, 'lib_books')
  expect(home.shelves.map((s) => s.id)).toContain('continue-listening')
  const d = await abs.itemDetail(SERVER, 'li_dune')
  expect(d).toMatchObject({ title: 'Dune', narrator: 'Scott Brick', seriesName: 'Dune Chronicles' })
  expect(d.chapters).toHaveLength(3)
  const found = await abs.search(SERVER, 'lib_books', 'dune')
  expect(found.books.map((b) => b.id)).toContain('li_dune')
  expect((await abs.seriesList(SERVER, 'lib_books')).cards.length).toBeGreaterThan(0)
  expect((await abs.authors(SERVER, 'lib_books')).length).toBeGreaterThan(0)
  expect((await abs.collection(SERVER, 'co_scifi')).books).toHaveLength(3)
  expect((await abs.playlist(SERVER, 'pl_roadtrip')).books).toHaveLength(3)
})

test('a session plays from the server place and syncs it', async () => {
  const s = await abs.startPlayback('li_dune')
  expect(s.tracks.length).toBeGreaterThan(0)
  const [url] = abs.trackUrls(s.tracks.map((t) => t.path))
  expect((await fetch(url)).ok).toBe(true)
  expect((await abs.syncSession(s.id, s.itemId, 60, 5, s.duration, Date.now())).ok).toBe(true)
  expect((await abs.closeSession(s.id, s.itemId, 61, 1, s.duration, Date.now())).ok).toBe(true)
  expect((await abs.serverPlace('li_dune')).currentTime).toBeCloseTo(61, 0)
})

test('a download fetches every track to disk, then plays offline', async () => {
  expect((await abs.startDownload('li_hobbit')).ok).toBe(true)
  for (let i = 0; i < 20; i++) {
    const step = await abs.downloadNext('li_hobbit')
    expect(step.ok).toBe(true)
    if (step.finished) break
  }
  const [kept] = await abs.downloads()
  expect(kept).toMatchObject({ id: 'li_hobbit', state: 'done' })
  expect(kept.bytes).toBeGreaterThan(0)
  const offlineSession = await abs.startPlayback('li_hobbit')
  for (const t of offlineSession.tracks) expect(statSync(t.path.replace(/^file:\/\//, '')).size).toBeGreaterThan(0)
  // The player is handed these URLs: each must be the file on disk, never sent to the server.
  const urls = abs.trackUrls(offlineSession.tracks.map((t) => t.path))
  expect(urls).toEqual(offlineSession.tracks.map((t) => t.path))
  for (const u of urls) expect(statSync(u.replace(/^file:\/\//, '')).size).toBeGreaterThan(0)
  expect((await abs.removeDownload('li_hobbit')).ok).toBe(true)
  expect(await abs.downloads()).toHaveLength(0)
})

/** Steps a book's download as the app's loop does, without waiting for it. */
function pump(id: string) {
  return (async () => {
    for (let i = 0; i < 20; i++) {
      if ((await abs.nextDownload()) !== id) return
      const step = await abs.downloadNext(id)
      if (!step.ok || step.finished) return
    }
  })()
}
const info = async (id: string) => (await abs.downloads()).find((d) => d.id === id)

test('a download queues behind the running one, pauses keeping its bytes, and resumes with a Range request', async () => {
  expect((await abs.startDownload('li_martian')).ok).toBe(true)
  expect((await abs.startDownload('li_gen_001')).ok).toBe(true)
  expect((await info('li_martian'))?.state).toBe('queued')
  expect(await abs.nextDownload()).toBe('li_martian')
  const first = pump('li_martian')
  await Bun.sleep(400)
  expect((await info('li_martian'))?.state).toBe('downloading')
  expect((await info('li_gen_001'))?.state).toBe('queued')
  const mid = await info('li_martian')
  expect(mid!.received).toBeGreaterThan(0)
  expect(mid!.received).toBeLessThan(mid!.total)

  await abs.pauseDownload('li_martian')
  await first
  const paused = await info('li_martian')
  expect(paused).toMatchObject({ state: 'paused' })
  expect(paused!.received).toBeGreaterThan(0)
  // The paused book steps aside: the queued one is next.
  expect(await abs.nextDownload()).toBe('li_gen_001')
  await abs.pauseDownload('li_gen_001')
  expect((await info('li_gen_001'))?.state).toBe('paused')
  expect(await abs.nextDownload()).toBe('')

  await abs.resumeDownload('li_martian')
  expect((await info('li_martian'))?.state).toBe('queued')
  await pump('li_martian')
  const done = await info('li_martian')
  expect(done).toMatchObject({ state: 'done', progress: 1 })
  expect(done!.finishedAt).toBeGreaterThan(0)
  // The whole file arrived, the second part asked for from where the pause left it.
  expect(done!.bytes).toBe(done!.total)
  const ranges = (await (await fetch(`${SERVER}/__mock/ranges`)).json()) as string[]
  expect(ranges.some((r) => /^bytes=[1-9]\d*-$/.test(r))).toBe(true)

  // Clear hides finished rows from the popover; the book stays downloaded.
  await abs.clearFinishedDownloads()
  expect(await info('li_martian')).toMatchObject({ state: 'done', cleared: true })
  expect((await abs.libraryItems(SERVER, 'lib_books', 'title', 'downloaded', 24)).books.map((b) => b.id)).toContain('li_martian')
  expect((await abs.removeDownload('li_martian')).ok).toBe(true)
})

test('cancelling a running download stops it and deletes what it had', async () => {
  await abs.resumeDownload('li_gen_001')
  const run = pump('li_gen_001')
  await Bun.sleep(300)
  expect((await info('li_gen_001'))?.state).toBe('downloading')
  expect((await abs.removeDownload('li_gen_001')).ok).toBe(true)
  await run
  expect(await info('li_gen_001')).toBeUndefined()
  expect(existsSync(join(root, encodeURIComponent('li_gen_001')))).toBe(false)
  expect(await abs.nextDownload()).toBe('')
})

test('signing out forgets the tokens', async () => {
  await abs.logout()
  expect(abs.session().signedIn).toBe(false)
})
