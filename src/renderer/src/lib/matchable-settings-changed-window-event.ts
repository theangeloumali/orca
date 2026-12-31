import { hostWindowEvent } from './host-window-event'

const matchableSettingsChanged = hostWindowEvent('orca:matchable-settings-changed')

export const emitMatchableSettingsChanged = matchableSettingsChanged.emit
export const onMatchableSettingsChanged = matchableSettingsChanged.on
