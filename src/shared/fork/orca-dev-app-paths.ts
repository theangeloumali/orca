import { join } from 'node:path'

export const ORCA_DEV_LAUNCH_MARKER_FILE = 'orca-dev-launched.json'

export const ORCA_DEV_APP_USER_DATA_DIR_NAME = 'OrcaDev'

export function getOrcaDevAppUserDataPath(appDataPath: string): string {
  return join(appDataPath, ORCA_DEV_APP_USER_DATA_DIR_NAME)
}

export function getOrcaProdUserDataPath(appDataPath: string): string {
  return join(appDataPath, 'orca')
}
