import { getRebootLaunch } from '../../../daemon/providers/lifecycle/fresh-daemon-launch'
import type { SleepingAgentSessionRecord } from '../../../../shared/agent-session/lifecycle/agent-session-resume'
import { OrcaRuntimeWithRestoredPaneStart } from './restored-pane-materialize'
import { markResumedRecordLive } from './sleep-record-pane-claim'
import { runRebootResumeSweep, waitUntilWindowReady } from './reboot-resume-sweep'
import { rebootResumePanes } from './slept-workspace-wake'

export abstract class OrcaRuntimeWithRebootResume extends OrcaRuntimeWithRestoredPaneStart {
  private rebootResumeSweep: Promise<void> | null = null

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
    void this.resumeRebootedAgentPanes()
    return report
  }

  /** Once per launch: after a reboot, resumes the agents it ended in place, shown or not. Never rejects. */
  resumeRebootedAgentPanes(): Promise<void> {
    const rebootLaunch = getRebootLaunch()
    this.rebootResumeSweep ??= runRebootResumeSweep(
      rebootLaunch
        ? rebootResumePanes(
            this.readLocalSleepingAgentSessions(),
            (paneKey, worktreeId) => this.mainHoldsSleptPane(worktreeId, paneKey),
            Date.now(),
            rebootLaunch.previousBootStartedAtMs
          )
        : [],
      {
        startInMain: (pane) => this.ensureRestoredPaneStarted(pane, { automatic: true }),
        wakeInWindow: async (worktreeId, paneKey) =>
          (await this.notifier?.resumeSleepingAgents?.(worktreeId, paneKey, {
            reason: 'reboot'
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
      console.warn('[reboot-resume] resuming rebooted agents failed', error)
    })
    return this.rebootResumeSweep
  }
}
