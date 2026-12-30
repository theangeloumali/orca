type DaemonPid = number | undefined

const deniedFoldersByDaemonPid = new Map<DaemonPid, Set<string>>()

export function noteDaemonFolderDenied(daemonPid: DaemonPid, folder: string): void {
  const denied = deniedFoldersByDaemonPid.get(daemonPid) ?? new Set<string>()
  deniedFoldersByDaemonPid.set(daemonPid, denied.add(folder))
}

export function noteDaemonFolderReadable(daemonPid: DaemonPid, folder: string): void {
  const denied = deniedFoldersByDaemonPid.get(daemonPid)
  denied?.delete(folder)
  if (denied?.size === 0) {
    deniedFoldersByDaemonPid.delete(daemonPid)
  }
}

export function hasDaemonDeniedFolder(daemonPid: DaemonPid): boolean {
  return deniedFoldersByDaemonPid.has(daemonPid)
}
