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
