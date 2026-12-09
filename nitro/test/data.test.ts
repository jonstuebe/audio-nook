// The data layer against the mock Audiobookshelf server (../app/mock), with the Keychain, MMKV
// and NookAudio's file calls swapped for memory and Bun's fetch. Runs with `bun test`.
import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAbs } from '../src/data/abs'
import { memoryKv, memoryStore, type Files } from '../src/data/types'

const PORT = 13399
const SERVER = `http://127.0.0.1:${PORT}`
let mock: ReturnType<typeof Bun.spawn>
const root = mkdtempSync(join(tmpdir(), 'nook-test-'))

// NookAudio.download's job, done with fetch and Bun.write.
const files: Files = {
  root,
  async download(_job, url, headers, to) {
    const res = await fetch(url, { headers })
    if (!res.ok) return { status: res.status, bytes: 0 }
    const bytes = await Bun.write(to, await res.arrayBuffer())
    return { status: res.status, bytes }
  },
  cancel() {},
  async remove(path) { rmSync(path, { recursive: true, force: true }) },
}

const abs = createAbs(memoryStore(), { kv: memoryKv(), files })

beforeAll(async () => {
  mock = Bun.spawn(['bun', join(import.meta.dir, '../../app/mock/server.ts')], { env: { ...process.env, PORT: String(PORT) }, stdout: 'ignore', stderr: 'ignore' })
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
  expect(page.books.map((b) => b.title)).toEqual(['Dune', 'Dune Messiah', 'The Hobbit', 'The Martian'])
  const started = await abs.libraryItems(SERVER, 'lib_books', 'title', 'in-progress', 24)
  expect(started.books.map((b) => b.id)).toEqual(['li_dune'])
})

test('home shelves, detail, search and groups', async () => {
  const home = await abs.home(SERVER, 'lib_books')
  expect(home.shelves.map((s) => s.id)).toContain('continue-listening')
  const d = await abs.itemDetail(SERVER, 'li_dune')
  expect(d).toMatchObject({ title: 'Dune', narrator: 'Scott Brick', seriesName: 'Dune Chronicles' })
  expect(d.chapters).toHaveLength(3)
  const found = await abs.search(SERVER, 'lib_books', 'dune')
  expect(found.books.map((b) => b.id)).toContain('li_dune')
  expect((await abs.seriesList(SERVER, 'lib_books')).length).toBeGreaterThan(0)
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
  expect((await abs.removeDownload('li_hobbit')).ok).toBe(true)
  expect(await abs.downloads()).toHaveLength(0)
})

test('signing out forgets the tokens', async () => {
  await abs.logout()
  expect(abs.session().signedIn).toBe(false)
})
