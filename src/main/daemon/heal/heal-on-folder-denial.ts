import type { TerminalServiceHealResult } from '#shared/terminal/daemon/terminal-service-heal-result'
import { probeFolderAccessForFreshDaemon } from '../permissions/daemon-folder-access-probe'
import { healTerminalService, terminalServiceHealBlockedReason } from './terminal-service-heal'

export type FolderDenialHealDeps = {
  blockedReason: typeof terminalServiceHealBlockedReason
  probe: typeof probeFolderAccessForFreshDaemon
  heal: typeof healTerminalService
}

const REAL_DEPS: FolderDenialHealDeps = {
  blockedReason: terminalServiceHealBlockedReason,
  probe: probeFolderAccessForFreshDaemon,
  heal: healTerminalService
}

/** Replaces the denying service only when a fresh one could read the folder; otherwise the Fix notice stays. */
export async function healTerminalServiceOnFolderDenial(
  cwd: string,
  denyingDaemonPid: number | undefined,
  isStillDenied: () => boolean,
  deps: FolderDenialHealDeps = REAL_DEPS
): Promise<TerminalServiceHealResult> {
  if (denyingDaemonPid === undefined) {
    return { status: 'skipped', reason: 'no_service' }
  }
  // The probe spawns a helper process: skip it while no heal could run anyway.
  const blocked = deps.blockedReason('folder_access_denied')
  if (blocked) {
    return { status: 'skipped', reason: blocked }
  }
  const freshAccess = await deps.probe(cwd).catch(() => 'unknown' as const)
  if (freshAccess !== 'ok') {
    return { status: 'skipped', reason: 'fresh_service_also_denied' }
  }
  return deps.heal('folder_access_denied', {
    expectedDaemonPid: denyingDaemonPid,
    stillNeeded: isStillDenied
  })
}
