import { useSyncExternalStore } from 'react'
import { usePrefersReducedMotion } from '@/hooks/theme/usePrefersReducedMotion'
import {
  getWindowParkVisible,
  subscribeWindowParkVisibility
} from '@/lib/window-activity/window-park-visibility'

const listeners = new Set<() => void>()
let stopWatching: (() => void) | null = null

function subscribeSharedVisibility(listener: () => void): () => void {
  listeners.add(listener)
  stopWatching ??= subscribeWindowParkVisibility(() => listeners.forEach((notify) => notify()))
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      stopWatching?.()
      stopWatching = null
    }
  }
}

const isVisibleOnServer = (): boolean => false

export function useAgentIconWindowVisible(): boolean {
  return useSyncExternalStore(subscribeSharedVisibility, getWindowParkVisible, isVisibleOnServer)
}

export function useAgentIconMotionActive(): boolean {
  const isWindowVisible = useAgentIconWindowVisible()
  const prefersReducedMotion = usePrefersReducedMotion()
  return isWindowVisible && !prefersReducedMotion
}
