import type { TerminalServiceHealResult } from '#shared/terminal/daemon/terminal-service-heal-result'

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
  let wait: { daemonPid: number; startedAtMs: number } | null = null
  const daemonPidsWithPendingRetry = new Set<number>()

  function retryLater(daemonPid: number, retry: () => Promise<TerminalServiceHealResult>): void {
    if (daemonPidsWithPendingRetry.has(daemonPid)) {
      return
    }
    daemonPidsWithPendingRetry.add(daemonPid)
    void deps
      .sleep(CHAT_RETRY_MS)
      .then(() => {
        daemonPidsWithPendingRetry.delete(daemonPid)
        return retry()
      })
      .then(
        (result) => {
          if (result.status === 'skipped' && result.reason === 'in_flight') {
            retryLater(daemonPid, retry)
          }
          console.info('[terminal-heal] retried after chats', result)
        },
        (error: unknown) => console.warn('[terminal-heal] the retry after chats failed', error)
      )
  }

  return {
    retryLater,
    stillWorking: async (daemonPid: number): Promise<boolean> => {
      if (!(await deps.chatsWorking().catch(() => UNKNOWN_COUNTS_AS_WORKING))) {
        wait = null
        return false
      }
      if (wait?.daemonPid !== daemonPid) {
        wait = { daemonPid, startedAtMs: deps.now() }
      }
      if (deps.now() - wait.startedAtMs < CHAT_WAIT_LIMIT_MS) {
        return true
      }
      // This heal goes ahead; a later one waits its own full time.
      wait = null
      return false
    }
  }
}
