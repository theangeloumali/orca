// Wakes the agents a resume window cut off, a few at a time: main starts the panes it holds, the window
// the rest (main too, when no window takes them).
import { forEachWithConcurrency } from '../../../../shared/concurrency/map-with-concurrency'
import type { AgentResumeWindow } from '../../agent-resume/agent-resume-window'
import type { RestoredPane } from '../../terminal/recovery/restored-pane-start'
import type { RebootResumePane } from './slept-workspace-wake'

/** A reboot that took many agents starts them a few at a time, like restart-resume's worker reopen. */
export const REBOOT_RESUME_START_CONCURRENCY = 3
const WINDOW_READY_TIMEOUT_MS = 60_000

export type RebootResumeSweepDeps = {
  startInMain: (pane: RestoredPane) => Promise<unknown>
  wakeInWindow: (worktreeId: string, paneKey: string) => Promise<boolean>
  /** Resolves once the window can take a wake; rejects if it never will, and main starts those panes. */
  whenWindowReady: () => Promise<void>
}

/** Runs `sweep` once per window; a repeat call for the same window gets the sweep already running. */
export function createPerWindowSweeps(
  sweep: (window: AgentResumeWindow) => Promise<void>
): (window: AgentResumeWindow) => Promise<void> {
  const sweepsByWindowId = new Map<string, Promise<void>>()
  return (window) => {
    let running = sweepsByWindowId.get(window.id)
    if (!running) {
      running = sweep(window)
      sweepsByWindowId.set(window.id, running)
    }
    return running
  }
}

/** Resolves when `isReady` holds after a graph sync; rejects after a minute. */
export function waitUntilWindowReady(
  isReady: () => boolean,
  subscribe: (check: () => void) => () => void,
  timeoutMs = WINDOW_READY_TIMEOUT_MS
): Promise<void> {
  return new Promise((resolve, reject) => {
    let unsubscribe = (): void => {}
    const timer = setTimeout(() => {
      unsubscribe()
      reject(new Error('window_not_ready'))
    }, timeoutMs)
    const check = (): void => {
      if (isReady()) {
        clearTimeout(timer)
        unsubscribe()
        resolve()
      }
    }
    unsubscribe = subscribe(check)
    check()
  })
}

export async function runRebootResumeSweep(
  panes: readonly RebootResumePane[],
  deps: RebootResumeSweepDeps
): Promise<void> {
  // Main-held panes go first so panes waiting on the window never hold a slot they cannot use yet.
  const ordered = [
    ...panes.filter((entry) => entry.heldByMain),
    ...panes.filter((entry) => !entry.heldByMain)
  ]
  let windowReady: Promise<boolean> | null = null
  const whenWindowTakesWakes = (): Promise<boolean> =>
    (windowReady ??= deps.whenWindowReady().then(
      () => true,
      (error: unknown) => {
        console.warn(
          '[reboot-resume] the window never took the wakes; main starts those panes',
          error
        )
        return false
      }
    ))
  await forEachWithConcurrency(ordered, REBOOT_RESUME_START_CONCURRENCY, async (entry) => {
    try {
      // A pane main cannot place (its tab is gone) stays unstarted there and resumes on view.
      await (entry.heldByMain || !(await whenWindowTakesWakes())
        ? deps.startInMain(entry.pane)
        : deps.wakeInWindow(entry.pane.worktreeId, entry.paneKey))
    } catch (error) {
      console.warn('[reboot-resume] an agent pane did not resume', error)
    }
  })
}
