import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { TapGestureRecognizer, type ViewRef } from 'nitro-ui-renderer'
import { useDesktopInteraction, type DesktopInteractionOptions } from 'nitro-ui-desktop'

export type Resource<T> = { data: T | undefined; error: string; loading: boolean; reload: () => void }

/** Loads `load()` whenever `deps` change (an Exact `resource`): the last answer stays while the next loads. */
export function useResource<T>(load: () => Promise<T>, deps: unknown[]): Resource<T> {
  const [state, setState] = useState<{ data: T | undefined; error: string; loading: boolean }>({ data: undefined, error: '', loading: true })
  const [tick, setTick] = useState(0)
  const seq = useRef(0)
  useEffect(() => {
    const n = ++seq.current
    setState((s) => ({ ...s, loading: true }))
    load().then(
      (data) => { if (n === seq.current) setState({ data, error: '', loading: false }) },
      (e) => {
        if (n !== seq.current) return
        setState((s) => ({ ...s, error: (e as Error)?.message ?? String(e), loading: false }))
        if ((e as { reason?: string })?.reason === 'signed-out') signedOutListeners.forEach((f) => f())
      },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { ...state, reload }
}

export type Paged<T> = {
  items: T[]; total: number; error: string
  /** The first page is loading (nothing to show yet). */
  loading: boolean
  /** A later page is loading: the spinner under the grid. */
  loadingMore: boolean
  /** Every page is in. */
  done: boolean
  loaded: boolean
  /** Asks for the next page, unless one is loading or every page is in. */
  loadMore: () => void
  reload: () => void
}

/**
 * Infinite scrolling: page 0 when `deps` change (a library, a sort, a filter), then each next page
 * on `loadMore`, appended. An answer for a page from before a change is dropped. A server that
 * ignores paging (answering everything at once) ends it after the first page, by `total`.
 */
export function usePaged<T extends { id: string }>(load: (page: number) => Promise<{ total: number; items: T[] }>, deps: unknown[]): Paged<T> {
  const [state, setState] = useState({ items: [] as T[], total: 0, page: -1, error: '', loading: true, loadingMore: false, done: false })
  const [tick, setTick] = useState(0)
  const gen = useRef(0)
  const busy = useRef(false)
  const latest = useRef(state)
  latest.current = state
  const loadRef = useRef(load)
  loadRef.current = load

  const fetchPage = useCallback((page: number, g: number) => {
    busy.current = true
    setState((s) => ({ ...s, loading: page === 0, loadingMore: page > 0, error: '' }))
    loadRef.current(page).then(
      (r) => {
        if (g !== gen.current) return
        busy.current = false
        setState((s) => {
          const seen = new Set(page === 0 ? [] : s.items.map((x) => x.id))
          const items = page === 0 ? r.items : [...s.items, ...r.items.filter((x) => !seen.has(x.id))]
          return { items, total: r.total, page, error: '', loading: false, loadingMore: false, done: r.items.length === 0 || items.length >= r.total }
        })
      },
      (e) => {
        if (g !== gen.current) return
        busy.current = false
        setState((s) => ({ ...s, error: (e as Error)?.message ?? String(e), loading: false, loadingMore: false }))
        if ((e as { reason?: string })?.reason === 'signed-out') signedOutListeners.forEach((f) => f())
      },
    )
  }, [])

  useEffect(() => {
    const g = ++gen.current
    // A change starts over: the old rows go, so a new sort or filter never shows stale pages.
    setState({ items: [], total: 0, page: -1, error: '', loading: true, loadingMore: false, done: false })
    fetchPage(0, g)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  const loadMore = useCallback(() => {
    const s = latest.current
    if (busy.current || s.done || s.page < 0 || s.error) return
    fetchPage(s.page + 1, gen.current)
  }, [fetchPage])
  const reload = useCallback(() => setTick((t) => t + 1), [])
  return {
    items: state.items, total: state.total, error: state.error, loading: state.loading, loadingMore: state.loadingMore,
    done: state.done, loaded: state.page >= 0, loadMore, reload,
  }
}

const signedOutListeners = new Set<() => void>()
/** Runs when any resource finds the sign-in gone (a refused refresh). */
export function onSignedOut(f: () => void) {
  signedOutListeners.add(f)
  return () => { signedOutListeners.delete(f) }
}

/** A click (tap) recognizer list for `gestureRecognizers`, kept across renders. */
export function useTap(onTap: () => void, taps = 1) {
  const latest = useRef(onTap)
  latest.current = onTap
  return useMemo(() => {
    const g = new TapGestureRecognizer()
    g.numberOfTapsRequired = taps
    g.onTap = () => latest.current()
    return [g]
  }, [taps])
}

/** Hover, a pointing hand, and right-click for a view, through nitro-ui-desktop. */
export function useHover(ref: RefObject<ViewRef | null>, extra: Omit<DesktopInteractionOptions, 'onHoverChange'> = {}) {
  const [hovered, setHovered] = useState(false)
  useDesktopInteraction(ref, { cursor: 'pointer', ...extra, onHoverChange: setHovered })
  return hovered
}
