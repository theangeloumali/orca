// A resumed worker its restart cut mid-turn is asked, once, to go on with what it was doing.

import type { TuiAgent } from '#shared/agent-launch/catalog/tui-agent'
import { noteQuestionEdge } from '../../db/messages/question-edges'
import { isWorkerRestartResumeOpen } from '../../db/worker-dispatch/worker-restart-resume'
import { continueResumedAgent } from '../../../agent-resume/continue-resumed-agent'
import type { TerminalWorkerRestartResumeDeps } from './restart-resume-holds'

export type ResumedWorker = {
  dispatchId: string
  handle: string
  paneKey: string
  agent: TuiAgent
  /** Its composer was seen up already, so the prompt goes now. */
  agentReady: boolean
}

/** Sends the continue prompt; a worker that does not take it is reported resting, so mail continues it. */
export async function continueResumedWorker(
  deps: Pick<
    TerminalWorkerRestartResumeDeps,
    | 'getDb'
    | 'waitForAgentReady'
    | 'sendPrompt'
    | 'reportResting'
    | 'reportContinueWithheld'
    | 'setTimer'
  >,
  worker: ResumedWorker
): Promise<void> {
  try {
    const sent = await continueResumedAgent(deps, {
      handle: worker.handle,
      agent: worker.agent,
      agentReady: worker.agentReady,
      requestId: `${worker.dispatchId}:restart-continue`,
      // Stopped during the wait: the stop owns the outcome, and the agent is not asked to go on.
      stillWanted: () => {
        const db = deps.getDb()
        return db !== null && isWorkerRestartResumeOpen(db, worker.dispatchId)
      }
    })
    if (typeof sent === 'object') {
      // Enter would answer a dialog or submit someone's typing: the coordinator is told to clear it.
      await deps.reportContinueWithheld(worker.dispatchId, worker.handle, sent.withheldFor)
      return
    }
    if (!sent) {
      throw new Error('restart_resume_continue_not_taken')
    }
    if (sent === 'unobserved') {
      // No turn may follow whose end would decide a question held for this worker.
      noteQuestionEdge({ kind: 'dispatch', id: worker.dispatchId })
    }
  } catch (error) {
    console.warn('[orchestration] continuing a resumed terminal worker failed', {
      dispatchId: worker.dispatchId,
      error
    })
    // Its agent is alive in the rebound terminal: the coordinator hears it rests, and mail continues it.
    await deps.reportResting(worker.paneKey).catch(() => undefined)
    noteQuestionEdge({ kind: 'dispatch', id: worker.dispatchId })
  }
}
