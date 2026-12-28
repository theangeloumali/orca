// A reboot or heal replaces the PTY daemon and cuts its agents: a saved resume inside that window owes the
// mid-turn agent one continue, soon after the window.

import type { SleepingAgentSessionRecord } from '#shared/agent-session/lifecycle/agent-session-resume'
import { findAgentResumeWindowFor } from '../../../daemon/resume-window/agent-resume-window'
import { wantsRebootContinue } from '../../../runtime/agent-resume/continue-resumed-agent'
import type { ResumeSpawnAdmission } from '../../../pty/host-env/saved-resume-admission'
import type { RebootResume } from '../../../runtime/session-lifecycle/projection/reboot-resume-runtime'

type RebootContinueSpawn = {
  args: {
    resumeOrigin?: unknown
    connectionId?: string | null
    resumeProviderSession?: { id: string }
  }
  result: { isReattach?: boolean }
  resumeAdmission: ResumeSpawnAdmission | null
  deps: {
    runtime?: {
      parts: {
        recovery: {
          rebootResume: Pick<
            RebootResume,
            'isWorkerRestartResumePane' | 'continueRebootResumedAgent' | 'markResumedPaneLive'
          >
        }
      }
    }
    store?: { getSettings?(): { nativeChatResumeWorkOnRestart?: boolean } | undefined }
  }
}

/** A pane viewed hours after the window is a manual resume, not the window's: it gets no continue. */
const REBOOT_CONTINUE_WINDOW_MS = 10 * 60_000

// One continue per window, pane and conversation: the synchronous add keeps two racing resumes from both continuing.
const askedPaneSessions = new Set<string>()

/** Runs once the saved resume's spawn committed; the agent is asked to go on after its composer is up. */
export function continueAfterRebootResume(
  spawn: RebootContinueSpawn,
  paneKey: string | null
): void {
  const { args, result, resumeAdmission, deps } = spawn
  if (
    !paneKey ||
    args.resumeOrigin !== 'saved' ||
    args.connectionId ||
    result.isReattach ||
    resumeAdmission?.verdict !== 'admitted' ||
    // A dropped launch (dropAgentLaunch) started a plain shell or a fresh agent: nothing resumed.
    args.resumeProviderSession?.id !== resumeAdmission.refused.providerSession.id
  ) {
    return
  }
  const record: SleepingAgentSessionRecord | undefined = resumeAdmission.sourceRecord
  const rebootResume = deps.runtime?.parts.recovery.rebootResume
  // A resumed agent runs in this boot, so the next reboot must see its record as written in it.
  if (record) {
    void rebootResume
      ?.markResumedPaneLive(record)
      .catch((error: unknown) =>
        console.warn('[pty] marking a resumed pane live failed', { paneKey, error })
      )
  }
  if (!record) {
    return
  }
  const window = findAgentResumeWindowFor(record.updatedAt, Date.now() - REBOOT_CONTINUE_WINDOW_MS)
  if (!window) {
    return
  }
  const sessionId = resumeAdmission.refused.providerSession.id
  const asked = `${window.id}:${paneKey}:${sessionId}`
  if (askedPaneSessions.has(asked)) {
    return
  }
  askedPaneSessions.add(asked)
  if (
    !wantsRebootContinue({
      record,
      resumeWorkOnRestart: deps.store?.getSettings?.()?.nativeChatResumeWorkOnRestart === true,
      heldByWorkerResume: rebootResume?.isWorkerRestartResumePane(paneKey) === true,
      windowStartedAtMs: window.startedAtMs,
      windowEndedAtMs: window.endedAtMs
    })
  ) {
    return
  }
  void rebootResume
    ?.continueRebootResumedAgent({
      paneKey,
      agent: record.agent,
      sessionId,
      spawnedAt: Date.now()
    })
    .catch((error: unknown) =>
      console.warn('[pty] continuing an agent resumed after a reboot failed', { paneKey, error })
    )
}
