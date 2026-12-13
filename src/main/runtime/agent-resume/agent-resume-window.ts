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

let currentWindow: AgentResumeWindow | null = null
let windowCount = 0
const listeners = new Set<WindowListener>()

export function openAgentResumeWindow(window: Omit<AgentResumeWindow, 'id'>): AgentResumeWindow {
  windowCount += 1
  const opened = { ...window, id: `${window.reason}-${windowCount}` }
  currentWindow = opened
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
  return currentWindow
}

export function onAgentResumeWindowOpened(listener: WindowListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
