import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { IS_ORCA_DEV_APP } from '#shared/fork/orca-dev-app-flag'
import { ensureOrcaUserDir, orcaUserDir } from './orca-user-directory'

export function getOrcaHomeStateDir(home = homedir(), isDevApp = IS_ORCA_DEV_APP): string {
  return join(home, isDevApp ? '.orca-dev-app' : '.orca')
}

export function orcaStateDir(): string {
  return IS_ORCA_DEV_APP ? getOrcaHomeStateDir() : orcaUserDir()
}

export async function ensureOrcaStateDir(): Promise<void> {
  if (IS_ORCA_DEV_APP) {
    await mkdir(getOrcaHomeStateDir(), { recursive: true, mode: 0o700 })
    return
  }
  await ensureOrcaUserDir()
}
