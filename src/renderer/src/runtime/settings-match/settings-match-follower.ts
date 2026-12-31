import { HOSTS_BEFORE, isMethodMissing } from '#shared/older-versions/hosts-before'
import type { MatchableSettings } from '#shared/rpc-contract/client-ui/client-settings-rpc-results'
import { sleep } from '#shared/timers/sleep'

const SHORTEST_GAP_MS = 1000

export type SettingsMatchStatus = 'matching' | 'matched' | 'outdated' | 'copies-another' | 'failed'

export function createSettingsMatchFollower(deps: {
  source: () => string | null
  read: (source: string) => Promise<MatchableSettings>
  apply: (reply: MatchableSettings, source: string) => Promise<void>
  onStatus: (status: SettingsMatchStatus) => void
}): { matchNow: () => Promise<void> } {
  let running: Promise<void> | null = null
  let changedDuringRead = false
  let shownSource: string | null = null
  let earliestNextRead = 0

  const matchOnce = async (source: string): Promise<void> => {
    if (source !== shownSource) {
      shownSource = source
      deps.onStatus('matching')
    }
    try {
      const reply = await deps.read(source)
      if (deps.source() !== source) {
        changedDuringRead = true
        earliestNextRead = 0
        return
      }
      if (reply.copiesAnother) {
        deps.onStatus('copies-another')
        return
      }
      await deps.apply(reply, source)
      deps.onStatus('matched')
    } catch (error) {
      if (isMethodMissing(error, HOSTS_BEFORE.v1_4_328)) {
        deps.onStatus('outdated')
        return
      }
      console.error('[settings-match] Failed to match the main computer:', error)
      deps.onStatus('failed')
    }
  }

  const matchUntilCurrent = async (): Promise<void> => {
    do {
      const gap = earliestNextRead - performance.now()
      if (gap > 0) {
        await sleep(gap)
      }
      changedDuringRead = false
      const source = deps.source()
      if (source === null) {
        shownSource = null
        return
      }
      earliestNextRead = performance.now() + SHORTEST_GAP_MS
      await matchOnce(source)
    } while (changedDuringRead)
  }

  return {
    matchNow: () => {
      if (running) {
        changedDuringRead = true
        return running
      }
      running = matchUntilCurrent().finally(() => {
        running = null
      })
      return running
    }
  }
}
