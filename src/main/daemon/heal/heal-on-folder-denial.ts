import { probeFolderAccessForFreshDaemon } from '../permissions/daemon-folder-access-probe'
import { healTerminalService, type TerminalServiceHealResult } from './terminal-service-heal'

export type FolderDenialHealDeps = {
  probe: typeof probeFolderAccessForFreshDaemon
  heal: typeof healTerminalService
}

const REAL_DEPS: FolderDenialHealDeps = {
  probe: probeFolderAccessForFreshDaemon,
  heal: healTerminalService
}

/** Replaces the service only when a fresh one could read the folder; otherwise the Fix notice stays. */
export async function healTerminalServiceOnFolderDenial(
  cwd: string,
  deps: FolderDenialHealDeps = REAL_DEPS
): Promise<TerminalServiceHealResult> {
  const freshAccess = await deps.probe(cwd).catch(() => 'unknown' as const)
  if (freshAccess !== 'ok') {
    return { status: 'skipped', reason: 'fresh_service_also_denied' }
  }
  return deps.heal('folder_access_denied')
}
