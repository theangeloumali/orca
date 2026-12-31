import { useEffect } from 'react'
import { onMatchableSettingsChanged } from '@/lib/matchable-settings-changed-window-event'
import { useRuntimeHostStatusSelector } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { toRuntimeExecutionHostId } from '#shared/execution-host/execution-host'
import type { RuntimeEnvironmentStatus } from '#shared/remote-runtime/host-status/runtime-host-status'
import { mainComputerOf, matchAfterChangeHere, matchSettingsNow } from './settings-match'

const answers = (entry: RuntimeEnvironmentStatus | undefined): boolean => Boolean(entry?.status)

export default function SettingsMatchFollower({ source }: { source: string }): null {
  const environmentId = useAppStoreKey(
    'runtimeEnvironments',
    (environments) => mainComputerOf(environments, source)?.id ?? null
  )
  const reachable = useRuntimeHostStatusSelector(environmentId, answers)
  const settings = useAppStoreKey('settings')
  useEffect(() => {
    if (environmentId === null || !reachable) {
      return
    }
    void matchSettingsNow()
    return onMatchableSettingsChanged(
      () => void matchSettingsNow(),
      toRuntimeExecutionHostId(environmentId)
    )
  }, [source, environmentId, reachable])
  useEffect(() => {
    if (settings && reachable) {
      matchAfterChangeHere(settings, source)
    }
  }, [settings, source, reachable])
  return null
}
