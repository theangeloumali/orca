/** A span of time whose cut-off agents get resumed: a reboot, or a terminal-service heal. */
export type AgentResumeWindow = {
  /** Fresh per window, so per-pane "continue once" bookkeeping starts over. */
  id: string
  reason: 'reboot' | 'heal'
  /** Records updated from here on were cut off by this window's restart. */
  startedAtMs: number
  /** Records updated from here on belong to the resume itself. */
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

/** The newest window that cut off a record written at updatedAtMs, if it ended at or after endedSinceMs. */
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

// A heal can open while a reboot's panes still resume: each record answers to the window that cut it off.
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
