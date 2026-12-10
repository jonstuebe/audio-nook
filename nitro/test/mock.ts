// The mock Audiobookshelf server (../app/mock/server.ts) with two test-only additions, so paging
// and download progress can be seen. app/ is left as it is: this file adds to its fixtures and
// wraps its Bun.serve before loading it.
//
//   MOCK_EXTRA_BOOKS=120   adds that many generated books to the Audiobooks library, so it pages.
//   MOCK_THROTTLE_KBPS=256 sends track audio at that many KB per second, with an ETag, so a
//                          download takes a while and URLSession can pause and resume it.
//   MOCK_TRACK_SECONDS=600 the length of each generated book's track (8 kHz mono: 16 KB/s).
//
// GET /__mock/down?seconds=10 stops listening for that long, then serves again with its state.
// GET /__mock/ranges answers the Range headers asked for track audio so far (for the tests).
//
//   MOCK_EXTRA_BOOKS=120 MOCK_THROTTLE_KBPS=256 bun test/mock.ts
import { BOOKS } from '../../app/mock/fixtures.ts'

const EXTRA = Number(process.env.MOCK_EXTRA_BOOKS ?? 0)
const KBPS = Number(process.env.MOCK_THROTTLE_KBPS ?? 0)
const SECONDS = Number(process.env.MOCK_TRACK_SECONDS ?? 600)

const FIRST = ['Silent', 'Hidden', 'Northern', 'Last', 'Glass', 'Iron', 'Distant', 'Winter', 'Burning', 'Quiet', 'Lost', 'Golden']
const SECOND = ['Harbor', 'Orchard', 'Signal', 'Kingdom', 'River', 'Atlas', 'Lantern', 'Garden', 'Frontier', 'Archive']
const AUTHORS = [['au_herbert', 'Frank Herbert'], ['au_tolkien', 'J. R. R. Tolkien'], ['au_weir', 'Andy Weir'], ['au_various', 'Various Authors']] as const

for (let i = 0; i < EXTRA; i++) {
  const n = String(i + 1).padStart(3, '0')
  const [authorId, author] = AUTHORS[i % AUTHORS.length]
  BOOKS.push({
    id: `li_gen_${n}`, libraryId: 'lib_books',
    title: `The ${FIRST[i % FIRST.length]} ${SECOND[Math.floor(i / FIRST.length) % SECOND.length]}${i >= FIRST.length * SECOND.length ? ` ${Math.floor(i / (FIRST.length * SECOND.length)) + 1}` : ''}`,
    author, narrator: 'Various', description: `Generated book ${n}, so the library pages.`,
    addedAt: 1_500_000_000_000 + i * 3_600_000, authorId,
    color: [60 + ((i * 47) % 150), 70 + ((i * 31) % 140), 80 + ((i * 59) % 130)],
    tracks: [{ title: `Book ${n}`, duration: SECONDS }],
    chapters: [{ id: 0, start: 0, end: SECONDS / 2, title: 'Part One' }, { id: 1, start: SECONDS / 2, end: SECONDS, title: 'Part Two' }],
  })
}

const ranges: string[] = []
const TRACK = /^\/api\/items\/([^/]+)\/file\/(\d+)$/

/** A body sent at KBPS, in tenth-of-a-second slices. */
function throttled(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const reader = body.getReader()
  const slice = Math.max(1, Math.round((KBPS * 1024) / 10))
  let pending: Uint8Array | undefined
  return new ReadableStream({
    async pull(controller) {
      if (!pending?.length) {
        const r = await reader.read()
        if (r.done) return controller.close()
        pending = r.value
      }
      const out = pending.subarray(0, slice)
      pending = pending.subarray(slice)
      await Bun.sleep(100)
      controller.enqueue(out)
    },
    cancel() { void reader.cancel() },
  })
}

const serve = Bun.serve.bind(Bun)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(Bun as any).serve = (options: Parameters<typeof Bun.serve>[0] & { fetch: (req: Request) => Promise<Response> }) => {
  let server: ReturnType<typeof serve>
  const start = () => (server = serve({
    ...options,
    async fetch(req: Request) {
      const url = new URL(req.url)
      if (url.pathname === '/__mock/ranges') return Response.json(ranges)
      // The server going away for a while: it stops listening (connections are refused) and
      // comes back with what it knew (tokens, sessions, progress), as a network outage would.
      if (url.pathname === '/__mock/down') {
        const seconds = Number(url.searchParams.get('seconds') ?? 10)
        setTimeout(() => {
          server.stop(true)
          setTimeout(start, seconds * 1000)
        }, 50)
        return Response.json({ down: seconds })
      }
      const res = await options.fetch(req)
      const m = url.pathname.match(TRACK)
      if (!m || !res.ok) return res
      ranges.push(req.headers.get('range') ?? '')
      // A validator is what lets URLSession produce resume data on a pause.
      res.headers.set('etag', `"${m[1]}-${m[2]}-${SECONDS}"`)
      res.headers.set('last-modified', new Date(1_700_000_000_000).toUTCString())
      if (!KBPS || !res.body) return res
      return new Response(throttled(res.body), { status: res.status, headers: res.headers })
    },
  } as Parameters<typeof Bun.serve>[0]))
  return start()
}

await import('../../app/mock/server.ts')
if (EXTRA) console.log(`  + ${EXTRA} generated books in Audiobooks${KBPS ? `, audio throttled to ${KBPS} KB/s` : ''}`)
