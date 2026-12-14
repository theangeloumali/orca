import type { ForkUpdater } from './fork-updater'

// The fork's release job runs every 4 hours, so checking more often finds nothing new.
const FORK_UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000
const FORK_UPDATE_FIRST_CHECK_DELAY_MS = 60 * 1000

let checksStarted = false

/** Background checks, started once per process: shortly after launch, then each release cadence.
 * A tick while updates are Off only reschedules, so turning them back on needs no restart. */
export function startForkUpdateChecks(
  forkUpdater: Pick<ForkUpdater, 'check'>,
  backgroundChecksEnabled: () => boolean
): void {
  if (checksStarted) {
    return
  }
  checksStarted = true
  const checkThenReschedule = (): void => {
    const check = backgroundChecksEnabled() ? forkUpdater.check(false) : Promise.resolve()
    void check.finally(() => setTimeout(checkThenReschedule, FORK_UPDATE_CHECK_INTERVAL_MS).unref())
  }
  setTimeout(checkThenReschedule, FORK_UPDATE_FIRST_CHECK_DELAY_MS).unref()
}
