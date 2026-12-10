// A seek while paused is sent to the server shortly after, so the place isn't lost if the app
// then quits or the book is picked up on another device. Debounced, so dragging the scrubber or
// pressing skip a few times sends one sync with where it ended. While playing, the regular sync
// covers it.

export type Timers = { set: (f: () => void, ms: number) => unknown; clear: (t: unknown) => void }
const realTimers: Timers = { set: (f, ms) => setTimeout(f, ms), clear: (t) => clearTimeout(t as ReturnType<typeof setTimeout>) }

export const SEEK_SYNC_MS = 1000

export function createSeekSync(send: () => void, wait = SEEK_SYNC_MS, timers: Timers = realTimers) {
  let pending: unknown
  const cancel = () => {
    if (pending !== undefined) timers.clear(pending)
    pending = undefined
  }
  return {
    /** A seek happened; `playing` says whether the book is playing. */
    seeked(playing: boolean) {
      if (playing) return
      cancel()
      pending = timers.set(() => { pending = undefined; send() }, wait)
    },
    cancel,
  }
}
