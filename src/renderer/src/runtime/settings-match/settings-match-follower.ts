import { HOSTS_BEFORE, isMethodMissing } from '#shared/older-versions/hosts-before'
import type { MatchableSettings } from '#shared/rpc-contract/client-ui/client-settings-rpc-results'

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

  const matchOnce = async (source: string): Promise<void> => {
    if (source !== shownSource) {
      shownSource = source
      deps.onStatus('matching')
    }
    try {
      const reply = await deps.read(source)
      if (deps.source() !== source) {
        changedDuringRead = true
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
      changedDuringRead = false
      const source = deps.source()
      if (source === null) {
        shownSource = null
        return
      }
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
