import type { DaemonPtyCwdClass } from '#shared/telemetry/daemon-adoption-telemetry'

const deniedFoldersByDaemon = new Map<string, Set<DaemonPtyCwdClass>>()

export function noteDaemonFolderDenied(daemonKey: string, cwdClass: DaemonPtyCwdClass): void {
  const denied = deniedFoldersByDaemon.get(daemonKey) ?? new Set<DaemonPtyCwdClass>()
  deniedFoldersByDaemon.set(daemonKey, denied.add(cwdClass))
}

export function noteDaemonFolderReadable(daemonKey: string, cwdClass: DaemonPtyCwdClass): void {
  const denied = deniedFoldersByDaemon.get(daemonKey)
  denied?.delete(cwdClass)
  if (denied?.size === 0) {
    deniedFoldersByDaemon.delete(daemonKey)
  }
}

export function hasDaemonDeniedFolder(daemonKey: string): boolean {
  return deniedFoldersByDaemon.has(daemonKey)
}
