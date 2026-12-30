export type AgentResumeWindow = {
  id: string
  reason: 'reboot' | 'heal'
  startedAtMs: number
  endedAtMs: number
}

type WindowListener = (window: AgentResumeWindow) => void

const openedWindows: AgentResumeWindow[] = []
const listeners = new Set<WindowListener>()

export function openAgentResumeWindow(window: Omit<AgentResumeWindow, 'id'>): AgentResumeWindow {
  const opened = { ...window, id: `${window.reason}-${openedWindows.length + 1}` }
  openedWindows.push(opened)
  for (const listener of listeners) {
    try {
      listener(opened)
    } catch (error) {
      console.warn('[agent-resume] a resume window listener failed', error)
    }
  }
  return opened
}

export function getAgentResumeWindow(): AgentResumeWindow | null {
  return openedWindows.at(-1) ?? null
}

export function pickAgentResumeWindow(
  windows: readonly AgentResumeWindow[],
  updatedAtMs: number,
  endedSinceMs: number
): AgentResumeWindow | null {
  for (let index = windows.length - 1; index >= 0; index -= 1) {
    const window = windows[index]!
    if (
      window.endedAtMs >= endedSinceMs &&
      updatedAtMs >= window.startedAtMs &&
      updatedAtMs < window.endedAtMs
    ) {
      return window
    }
  }
  return null
}

export function findAgentResumeWindowFor(
  updatedAtMs: number,
  endedSinceMs: number
): AgentResumeWindow | null {
  return pickAgentResumeWindow(openedWindows, updatedAtMs, endedSinceMs)
}

export function onAgentResumeWindowOpened(listener: WindowListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
