import type { SleepingAgentSessionRecord } from '#shared/agent-session/lifecycle/agent-session-resume'
import { setAttachedChatWorkingReader } from '../../../daemon/heal/heal-chat-wait'
import { healStaleTerminalServiceAfterStartup } from '../../../daemon/heal/terminal-service-heal'
import {
  getAgentResumeWindow,
  onAgentResumeWindowOpened,
  type AgentResumeWindow
} from '../../../daemon/resume-window/agent-resume-window'
import { getStructuredAgentSessionHost } from '../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import {
  continueResumedAgent,
  rebootContinueStillWanted
} from '../../agent-resume/continue-resumed-agent'
import type { RebootContinueRequest } from '../../agent-resume/reboot-continue-request'
import { claimResumedProcessContinue } from '../../agent-resume/resumed-process-continue-claim'
import { reopenedWorkerTerminals } from '../../orchestration/workers/restart-resume/reopened-worker-terminals'
import type { TerminalWorkerRestartResume } from '../../orchestration/workers/restart-resume/terminal-worker-restart-resume'
import type { WorkerRecoveryDeps } from '../../orchestration/workers/worker-recovery-contract'
import { markResumedRecordLive } from './sleep-record-pane-claim'
import {
  createPerWindowSweeps,
  runRebootResumeSweep,
  waitUntilWindowReady
} from './reboot-resume-sweep'
import { rebootResumePanes } from './slept-workspace-wake'

export class RebootResume {
  private readonly sweepWindow = createPerWindowSweeps((window) => this.runWindowSweep(window))
  private stopWatchingWindows: (() => void) | null = null

  constructor(
    private readonly deps: Pick<
      WorkerRecoveryDeps,
      'window' | 'host' | 'sessions' | 'restoredPanes' | 'mobileTerminals'
    >,
    private readonly workerResume: TerminalWorkerRestartResume
  ) {}

  markResumedPaneLive(record: SleepingAgentSessionRecord): Promise<void> {
    const { sessions } = this.deps
    return markResumedRecordLive(
      (edit) =>
        sessions.commitWorkspaceSessionEdit(sessions.sessionHostIdOf(record.worktreeId), edit),
      record.paneKey,
      record
    )
  }

  start(): void {
    this.stopWatchingWindows ??= onAgentResumeWindowOpened((window) => {
      void this.sweepWindow(window)
    })
    setAttachedChatWorkingReader(
      async () => (await getStructuredAgentSessionHost()?.reads.relayedAgentWorking()) === true
    )
    void healStaleTerminalServiceAfterStartup().then(
      (result) => console.info('[terminal-heal] startup check', result),
      (error: unknown) => console.warn('[terminal-heal] the startup check failed', error)
    )
    const alreadyOpen = getAgentResumeWindow()
    if (alreadyOpen) {
      void this.sweepWindow(alreadyOpen)
    }
  }

  isWorkerRestartResumePane(paneKey: string): boolean {
    return this.workerResume.continuesPane(paneKey)
  }

  async continueRebootResumedAgent({
    paneKey,
    agent,
    sessionId,
    spawnedAt
  }: RebootContinueRequest): Promise<void> {
    const { host, mobileTerminals } = this.deps
    const { service } = host
    const handle = service.parts.records.getTerminalHandleForPaneKey(paneKey)
    if (!handle) {
      return
    }
    const terminals = reopenedWorkerTerminals(service, mobileTerminals)
    const sent = await continueResumedAgent(terminals, {
      handle,
      agent,
      requestId: `${paneKey}:${sessionId}:reboot-continue`,
      stillWanted: () =>
        service.parts.records.getTerminalHandleForPaneKey(paneKey) === handle &&
        rebootContinueStillWanted({
          rows: host.inputs.getAgentProviderSessionRowsForPane?.(paneKey) ?? [],
          conversation: terminals.paneConversation(paneKey, sessionId),
          spawnedAt
        }) &&
        claimResumedProcessContinue(service.parts.input.getTerminalPromptRequestBinding(handle))
    })
    if (!sent || typeof sent === 'object') {
      console.warn('[pty] a resumed agent did not take its reboot continue', { paneKey, sent })
    }
  }

  private runWindowSweep(resumeWindow: AgentResumeWindow): Promise<void> {
    const { window, sessions, restoredPanes } = this.deps
    return runRebootResumeSweep(
      rebootResumePanes(
        sessions.readLocalSleepingAgentSessions(),
        (paneKey, worktreeId) => restoredPanes.mainHoldsSleptPane(worktreeId, paneKey),
        Date.now(),
        resumeWindow
      ),
      {
        startInMain: (pane) => restoredPanes.ensureRestoredPaneStarted(pane, { automatic: true }),
        wakeInWindow: async (worktreeId, paneKey) =>
          (await window.notifier?.resumeSleepingAgents?.(worktreeId, paneKey, {
            reason: resumeWindow.reason
          })) === true,
        whenWindowReady: () =>
          waitUntilWindowReady(
            () => window.graphStatus === 'ready',
            (check) => {
              window.graphSyncCallbacks.push(check)
              return () => {
                const index = window.graphSyncCallbacks.indexOf(check)
                if (index !== -1) {
                  window.graphSyncCallbacks.splice(index, 1)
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
