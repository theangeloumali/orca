import type { SleepingAgentSessionRecord } from '../../../../shared/agent-session/lifecycle/agent-session-resume'
import { healStaleTerminalServiceAfterStartup } from '../../../daemon/heal/terminal-service-heal'
import {
  getAgentResumeWindow,
  onAgentResumeWindowOpened,
  type AgentResumeWindow
} from '../../agent-resume/agent-resume-window'
import { OrcaRuntimeWithRestoredPaneStart } from './restored-pane-materialize'
import { markResumedRecordLive } from './sleep-record-pane-claim'
import {
  createPerWindowSweeps,
  runRebootResumeSweep,
  waitUntilWindowReady
} from './reboot-resume-sweep'
import { rebootResumePanes } from './slept-workspace-wake'

export abstract class OrcaRuntimeWithRebootResume extends OrcaRuntimeWithRestoredPaneStart {
  private readonly sweepWindow = createPerWindowSweeps((window) => this.runWindowSweep(window))
  private stopWatchingWindows: (() => void) | null = null

  /** A pane just resumed its saved record: stamp it as live in this boot, so a later reboot resumes it again. */
  markResumedPaneLive(record: SleepingAgentSessionRecord): Promise<void> {
    return markResumedRecordLive(
      (edit) =>
        this.commitWorkspaceSessionEdit(
          this.getWorkspaceSessionHostIdForWorktree(record.worktreeId),
          edit
        ),
      record.paneKey,
      record
    )
  }

  // Restored terminals are placed once this report's synchronous part has run: the sweep starts after it.
  override reportWorkerStopsAcrossRestartOnce(): Promise<void> {
    const report = super.reportWorkerStopsAcrossRestartOnce()
    void this.resumeCutOffAgentPanes()
    // A window opened from here on (a heal) sweeps at once; one already open was swept just above.
    this.stopWatchingWindows ??= onAgentResumeWindowOpened((window) => {
      void this.sweepWindow(window)
    })
    // Every platform: other heals wait for this first check, and it opens a heal window only after the sweep above.
    void healStaleTerminalServiceAfterStartup().then(
      (result) => console.info('[terminal-heal] startup check', result),
      (error: unknown) => console.warn('[terminal-heal] the startup check failed', error)
    )
    return report
  }

  /** Once per window: resumes the agents its restart cut off, in place, shown or not. Never rejects. */
  resumeCutOffAgentPanes(): Promise<void> {
    const window = getAgentResumeWindow()
    return window ? this.sweepWindow(window) : Promise.resolve()
  }

  private runWindowSweep(window: AgentResumeWindow): Promise<void> {
    return runRebootResumeSweep(
      rebootResumePanes(
        this.readLocalSleepingAgentSessions(),
        (paneKey, worktreeId) => this.mainHoldsSleptPane(worktreeId, paneKey),
        Date.now(),
        window
      ),
      {
        startInMain: (pane) => this.ensureRestoredPaneStarted(pane, { automatic: true }),
        wakeInWindow: async (worktreeId, paneKey) =>
          (await this.notifier?.resumeSleepingAgents?.(worktreeId, paneKey, {
            reason: window.reason
          })) === true,
        whenWindowReady: () =>
          waitUntilWindowReady(
            () => this.graphStatus === 'ready',
            (check) => {
              this.graphSyncCallbacks.push(check)
              return () => {
                const index = this.graphSyncCallbacks.indexOf(check)
                if (index !== -1) {
                  this.graphSyncCallbacks.splice(index, 1)
                }
              }
            }
          )
      }
    ).catch((error: unknown) => {
      console.warn('[reboot-resume] resuming cut-off agents failed', error)
    })
  }
}
