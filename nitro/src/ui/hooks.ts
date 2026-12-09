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
