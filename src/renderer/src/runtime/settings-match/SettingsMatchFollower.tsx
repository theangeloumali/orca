import { useEffect } from 'react'
import { onMatchableSettingsChanged } from '@/lib/matchable-settings-changed-window-event'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { toRuntimeExecutionHostId } from '#shared/execution-host/execution-host'
import {
  forgetSettledSettings,
  matchAfterChangeHere,
  matchSettingsNow,
  useMainComputer
} from './settings-match'

export default function SettingsMatchFollower({ source }: { source: string }): null {
  const { environmentId, reachable } = useMainComputer(source)
  const settings = useAppStoreKey('settings')
  useEffect(() => forgetSettledSettings, [source])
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
      matchAfterChangeHere(settings)
    }
  }, [settings, reachable])
  return null
}
