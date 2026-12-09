// A resumed agent that was cut mid-turn is asked, once, to go on with what it was doing.

import { AGENT_SESSION_RESTART_CONTINUATION_MESSAGE } from '../../../shared/agent-session/lifecycle/stopping/agent-session-restart-continuation'
import type { TuiAgent } from '../../../shared/agent-launch/catalog/tui-agent'
import type { AgentStatusIpcPayload } from '../../../shared/agent-status/contracts/agent-status-ipc-payload'
import { mainAgentState } from '../../../shared/agent-status/lifecycle/main-agent-status'
import {
  isSavedAgentOrigin,
  type SleepingAgentSessionRecord
} from '../../../shared/agent-session/lifecycle/agent-session-resume'
import type { TerminalWorkerRestartResumeDeps } from '../orchestration/workers/restart-resume/restart-resume-holds'

/** How long a resumed agent cut mid-turn has to take its continue prompt. */
const RESTART_CONTINUE_BUDGET_MS = 60_000
const RESTART_CONTINUE_RETRY_MS = 2_000

export type ContinueResumedAgentRequest = {
  handle: string
  agent: TuiAgent
  /** Names the send, so a retried start of the same continue is not pasted twice. */
  requestId: string
  /** Its composer was seen up already, so the prompt goes now. */
  agentReady?: boolean
  /** Checked after the wait; false means someone else owns the outcome and nothing is sent. */
  stillWanted: () => boolean
}

/** A pane started again in place takes input only once its new process is attached and its agent up. */
export async function continueResumedAgent(
  deps: Pick<TerminalWorkerRestartResumeDeps, 'waitForAgentReady' | 'sendPrompt' | 'setTimer'>,
  { handle, agent, requestId, agentReady = false, stillWanted }: ContinueResumedAgentRequest
): ReturnType<TerminalWorkerRestartResumeDeps['sendPrompt']> {
  const deadline = Date.now() + RESTART_CONTINUE_BUDGET_MS
  while (!agentReady && !(await deps.waitForAgentReady(handle, agent))) {
    if (Date.now() >= deadline) {
      throw new Error('restart_resume_agent_not_ready')
    }
    await new Promise<void>((resolve) => deps.setTimer(resolve, RESTART_CONTINUE_RETRY_MS))
  }
  if (!stillWanted()) {
    return true
  }
  // Sent once, even when it fails: a send can fail after writing, and a second paste could stack
  // a duplicate turn or double the composer text.
  return deps.sendPrompt(handle, AGENT_SESSION_RESTART_CONTINUATION_MESSAGE, requestId)
}

/** A turn opened at or after `since`, still running or over, on a row the agent itself reported. */
export function agentTurnStartedSince(
  rows: readonly Pick<
    AgentStatusIpcPayload,
    'state' | 'stateStartedAt' | 'turnStartedAt' | 'restoredUnconfirmed'
  >[],
  since: number
): boolean {
  return rows.some((row) => {
    // Older hosts stamp no turn opening: a row working since then still dates one.
    const openedAt = row.turnStartedAt ?? (row.state === 'working' ? row.stateStartedAt : undefined)
    return row.restoredUnconfirmed !== true && openedAt !== undefined && openedAt >= since
  })
}

/** The reboot continue goes only to the conversation it resumed, and only while nobody has taken a turn since. */
export function rebootContinueStillWanted({
  rows,
  conversation,
  spawnedAt
}: {
  rows: Parameters<typeof agentTurnStartedSince>[0]
  /** What the pane's live agent runs now, against the resumed conversation. */
  conversation: 'own' | 'other' | 'unknown'
  spawnedAt: number
}): boolean {
  return conversation !== 'other' && !agentTurnStartedSince(rows, spawnedAt)
}

export type RebootContinueFacts = {
  record:
    | Pick<
        SleepingAgentSessionRecord,
        'state' | 'mainAgent' | 'connectionId' | 'origin' | 'updatedAt'
      >
    | undefined
  resumeWorkOnRestart: boolean
  /** An orchestration worker's own restart resume already continues this pane. */
  heldByWorkerResume: boolean
  /** When the boot that just ended began: an older record belongs to an earlier boot. */
  previousBootStartedAtMs: number
  /** A record written since this launch began is this launch's own resume, already continued once. */
  rebootLaunchedAtMs: number
}

/** Only a local agent the boot that ended cut mid-turn, on a host that resumes work, and that nobody else continues. */
export function wantsRebootContinue({
  record,
  resumeWorkOnRestart,
  heldByWorkerResume,
  previousBootStartedAtMs,
  rebootLaunchedAtMs
}: RebootContinueFacts): boolean {
  return (
    resumeWorkOnRestart &&
    !heldByWorkerResume &&
    // The row reads working while a subagent or background task runs; the lead's own state says if its turn was cut.
    record !== undefined &&
    mainAgentState(record) === 'working' &&
    !record.connectionId &&
    isSavedAgentOrigin(record.origin) &&
    record.updatedAt >= previousBootStartedAtMs &&
    record.updatedAt < rebootLaunchedAtMs
  )
}
