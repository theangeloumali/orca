import { hostStructuredAgentSessionCurrentWork } from '../observations/structured-agent-session-host-current-work'
import type { StructuredAgentSessionCurrentWorkHost } from '../observations/structured-agent-session-host-current-work'
import type { StructuredAgentSessionHostSession } from '../host/structured-agent-session-host-types'
import { quitKeepsStructuredAgent } from './structured-agent-session-quit-keeps-agent'

/** A chat whose agent the terminal daemon runs is mid-reply, so restarting the daemon would cut it. */
export async function someRelayedAgentWorking<Child>(
  sessions: ReadonlyMap<string, { child: Child }>,
  isWorking: (sessionId: string) => Promise<boolean>,
  runsUnderDaemon: (sessionId: string, child: Child) => boolean
): Promise<boolean> {
  for (const [sessionId, session] of sessions) {
    if (
      runsUnderDaemon(sessionId, session.child) &&
      (await isWorking(sessionId).catch(() => false))
    ) {
      return true
    }
  }
  return false
}

/** The host's chats, read with the same current-work rule its clients see. */
export function hostRelayedAgentWorking(
  store: StructuredAgentSessionCurrentWorkHost['store'],
  sessions: ReadonlyMap<string, StructuredAgentSessionHostSession>
): Promise<boolean> {
  return someRelayedAgentWorking(
    sessions,
    async (id) =>
      (await hostStructuredAgentSessionCurrentWork({ store, sessions }, id))?.working() === true,
    quitKeepsStructuredAgent
  )
}
