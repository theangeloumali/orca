import { hostStructuredAgentSessionCurrentWork } from '../observations/structured-agent-session-host-current-work'
import type { StructuredAgentSessionCurrentWorkHost } from '../observations/structured-agent-session-host-current-work'
import type { StructuredAgentSessionHostSession } from '../host/structured-agent-session-host-types'
import { quitKeepsStructuredAgent } from './structured-agent-session-quit-keeps-agent'

export type RelayedAgentWork = { attached: number; working: boolean }

/** Chats whose agent the terminal daemon runs and this app has attached, and whether one is mid-reply. */
export async function relayedAgentWork<Child>(
  sessions: ReadonlyMap<string, { child: Child }>,
  isWorking: (sessionId: string) => Promise<boolean>,
  runsUnderDaemon: (sessionId: string, child: Child) => boolean
): Promise<RelayedAgentWork> {
  let attached = 0
  let working = false
  for (const [sessionId, session] of sessions) {
    if (!runsUnderDaemon(sessionId, session.child)) {
      continue
    }
    attached += 1
    working ||= await isWorking(sessionId).catch(() => false)
  }
  return { attached, working }
}

/** The host's chats, read with the same current-work rule its clients see. */
export function hostRelayedAgentWork(
  store: StructuredAgentSessionCurrentWorkHost['store'],
  sessions: ReadonlyMap<string, StructuredAgentSessionHostSession>
): Promise<RelayedAgentWork> {
  return relayedAgentWork(
    sessions,
    async (id) =>
      (await hostStructuredAgentSessionCurrentWork({ store, sessions }, id))?.working() === true,
    quitKeepsStructuredAgent
  )
}
