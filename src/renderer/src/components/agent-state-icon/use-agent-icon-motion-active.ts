import { useSyncExternalStore } from 'react'
import { usePrefersReducedMotion } from '@/hooks/theme/usePrefersReducedMotion'

// One main-process subscription serves every icon; a per-icon useWindowActive would add a listener per row.
const listeners = new Set<() => void>()
let windowActive = false
let stopWatching: (() => void) | null = null

function setWindowActive(next: boolean): void {
  if (next === windowActive) {
    return
  }
  windowActive = next
  listeners.forEach((listener) => listener())
}

function startWatching(): () => void {
  const ui = window.api?.ui
  if (typeof ui?.onWindowActiveChanged !== 'function' || typeof ui.isWindowActive !== 'function') {
    return () => {}
  }
  let disposed = false
  const unsubscribe = ui.onWindowActiveChanged(setWindowActive)
  void ui
    .isWindowActive()
    .then((value) => {
      if (!disposed) {
        setWindowActive(value)
      }
    })
    .catch(() => setWindowActive(false))
  return () => {
    disposed = true
    unsubscribe()
    setWindowActive(false)
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  stopWatching ??= startWatching()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      stopWatching?.()
      stopWatching = null
    }
  }
}

/** Whether Orca is the focused window; false until main answers, so a blurred start never animates. */
export function useAgentIconWindowActive(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => windowActive,
    () => false
  )
}

/** Loops run only while the window is focused and the user has not asked for reduced motion. */
export function useAgentIconMotionActive(): boolean {
  const focused = useAgentIconWindowActive()
  const reducedMotion = usePrefersReducedMotion()
  return focused && !reducedMotion
}
