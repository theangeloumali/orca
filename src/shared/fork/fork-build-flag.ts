import { IS_ORCA_DEV_APP } from './orca-dev-app-flag'

declare const ORCA_FORK_BUILD: boolean | undefined

export const IS_FORK_BUILD =
  (typeof ORCA_FORK_BUILD === 'boolean' && ORCA_FORK_BUILD) || IS_ORCA_DEV_APP
