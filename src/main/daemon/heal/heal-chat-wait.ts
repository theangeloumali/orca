const CHAT_RETRY_MS = 30_000
// A service already denied its folders fails those chats anyway, so a stuck one cannot hold the heal.
const CHAT_WAIT_LIMIT_MS = 10 * 60_000

/** The restarted service's own relays: one this app has not attached (kept from the last run) may
 *  be mid-reply too, and an unanswered listing is unknown. */
export function chatsMayBeWorking(
  relays: readonly { exit: unknown; attachedByCaller?: true }[] | null,
  attachedChatWorking: boolean
): boolean {
  if (relays === null) {
    return true
  }
  const live = relays.filter((relay) => relay.exit === null)
  return (
    live.length > 0 &&
    (attachedChatWorking || live.some((relay) => relay.attachedByCaller !== true))
  )
}

const UNKNOWN_COUNTS_AS_WORKING = true
let readAttachedChatWorking = async (): Promise<boolean> => UNKNOWN_COUNTS_AS_WORKING

export function setAttachedChatWorkingReader(reader: () => Promise<boolean>): void {
  readAttachedChatWorking = reader
}

export function attachedChatWorking(): Promise<boolean> {
  return readAttachedChatWorking()
}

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
      if (!(await deps.chatsWorking().catch(() => UNKNOWN_COUNTS_AS_WORKING))) {
        waitStartedAtMs = null
        return false
      }
      waitStartedAtMs ??= deps.now()
      if (deps.now() - waitStartedAtMs < CHAT_WAIT_LIMIT_MS) {
        return true
      }
      // This heal goes ahead; a later one waits its own full time.
      waitStartedAtMs = null
      return false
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
