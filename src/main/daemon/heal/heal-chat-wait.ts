const CHAT_RETRY_MS = 30_000
// A service already denied its folders fails those chats anyway, so a stuck one cannot hold the heal.
const CHAT_WAIT_LIMIT_MS = 10 * 60_000

export type HealChatWaitDeps = {
  now: () => number
  sleep: (ms: number) => Promise<void>
  /** A chat whose agent runs under the service is mid-reply. */
  chatsWorking: () => Promise<boolean>
}

/** An automatic heal waits for chats under the service to finish their reply, up to a limit. */
export function createHealChatWait(deps: HealChatWaitDeps) {
  let waitStartedAtMs: number | null = null
  let retryPending = false
  return {
    stillWorking: async (): Promise<boolean> => {
      if (!(await deps.chatsWorking().catch(() => false))) {
        waitStartedAtMs = null
        return false
      }
      waitStartedAtMs ??= deps.now()
      return deps.now() - waitStartedAtMs < CHAT_WAIT_LIMIT_MS
    },
    /** One retry at a time, after a pause. */
    retryLater: (retry: () => Promise<unknown>): void => {
      if (retryPending) {
        return
      }
      retryPending = true
      void deps
        .sleep(CHAT_RETRY_MS)
        .then(() => {
          retryPending = false
          return retry()
        })
        .then(
          (result) => console.info('[terminal-heal] retried after chats', result),
          (error: unknown) => console.warn('[terminal-heal] the retry after chats failed', error)
        )
    }
  }
}
