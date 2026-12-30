import type { BrowserWindow } from 'electron'
import type {
  InstallReadiness,
  LinuxPackageInstallInstructions,
  QuitAndInstallAdmission,
  UpdateCheckOptions,
  UpdateStatus
} from '../../shared/updater/update-status-types'
import type {
  RemoteServerUpdateInstallOptions,
  RemoteServerUpdateInstallResult,
  RemoteServerUpdaterSnapshot,
  RemoteServerUpdateSupport
} from '../../shared/remote-runtime/host-catalog/remote-server-update'
import type { ReleaseBuild, ReleaseChannel } from '../../shared/updater/release-channel'
import type { ReleaseBuildListOptions } from './releases/updater-release-build-cache'
import { UpdaterSetup, type UpdaterSetupOptions } from './lifecycle/updater-setup'
import type { UpdateInstallMode, UpdateInstallTrigger } from './lifecycle/updater-state'
import { wslMoveInstallHold } from './lifecycle/updater-wsl-move-install-hold'
import { OFFICIAL_UPDATES_DISABLED } from './fork-build-updates'
import { createForkUpdater } from './fork/create-fork-updater'
import { startForkUpdateChecks } from './fork/fork-update-checks'
import { setDesktopReportUpdateStatus } from '../orca-profiles/cloud-auth/desktop-client-report'
import { registerUpdaterService } from './updater-service-slot'

const updater = new UpdaterSetup()
setDesktopReportUpdateStatus(() => updater.getUpdateStatus())
// Fork builds update from the fork's own releases; the official updater stays off for them.
let automaticDownloads: () => boolean = () => true
// Headless serve hosts have no window to restart, so the fork updater acts only once one exists.
let forkUpdaterActive = false
const forkUpdater = OFFICIAL_UPDATES_DISABLED
  ? createForkUpdater({
      publish: (status) => updater.fork.publishExternalStatus(status),
      automaticDownloads: () => automaticDownloads(),
      windowsInstallDirectory: () => updater.fork.getWindowsInstallDirectory(),
      beforeQuit: (trigger) => updater.fork.prepareForkInstall(trigger),
      onInstallStopped: () => updater.fork.releasePreparedWindow()
    })
  : null

if (forkUpdater) {
  // Hoisted declarations; each already routes to the fork updater.
  updater.fork.routeRemoteUpdatesToFork({
    isActive: () => forkUpdaterActive,
    check: () => checkForUpdatesFromMenu(),
    download: downloadUpdate,
    install: quitAndInstall
  })
}

registerUpdaterService({
  getUpdateStatus: () => updater.getUpdateStatus(),
  isQuittingForUpdate: () => updater.isQuittingForUpdate(),
  isNativeUpdateInstallUnderWay: () => updater.isNativeUpdateInstallUnderWay(),
  applyTeamPolicyBeforeQuit: () => updater.applyTeamPolicyBeforeQuit(),
  recordInstallOnQuit: () => updater.recordInstallOnQuit(),
  applyAutomaticUpdatesSetting: () => updater.applyAutomaticUpdatesSetting()
})

export function resolveUpdateInstallMode(isServeMode: boolean): UpdateInstallMode {
  return updater.resolveUpdateInstallMode(isServeMode)
}

export function getUpdateStatus(): UpdateStatus {
  return updater.getUpdateStatus()
}

export function getRemoteServerUpdateSupport(): RemoteServerUpdateSupport {
  return updater.getRemoteServerUpdateSupport()
}

export function getRemoteServerUpdaterSnapshot(runtimeId: string): RemoteServerUpdaterSnapshot {
  return updater.getRemoteServerUpdaterSnapshot(runtimeId)
}

export function checkForRemoteServerUpdate(
  runtimeId: string,
  options?: UpdateCheckOptions
): RemoteServerUpdaterSnapshot {
  return updater.checkForRemoteServerUpdate(runtimeId, options)
}

export function downloadRemoteServerUpdate(runtimeId: string): RemoteServerUpdaterSnapshot {
  return updater.downloadRemoteServerUpdate(runtimeId)
}

export function installRemoteServerUpdate(
  runtimeId: string,
  options?: RemoteServerUpdateInstallOptions
): RemoteServerUpdateInstallResult {
  return updater.installRemoteServerUpdate(runtimeId, options)
}

export function checkForUpdates(): void {
  if (forkUpdater) {
    if (!forkUpdaterActive) {
      return
    }
    void forkUpdater.check(false)
    return
  }
  updater.checkForUpdates()
}

export function checkForUpdatesFromMenu(options?: UpdateCheckOptions): void {
  if (forkUpdater) {
    if (!forkUpdaterActive) {
      return
    }
    void forkUpdater.check(true)
    return
  }
  updater.checkForUpdatesFromMenu(options)
}

/** Tells a pending fork swap that this build started cleanly; the main window's first load calls it. */
export async function markForkBuildLaunched(): Promise<void> {
  await forkUpdater?.markLaunched()
}

export function applyAutomaticUpdatesSetting(): void {
  updater.applyAutomaticUpdatesSetting()
}

export function downloadUpdate(): void {
  if (forkUpdater) {
    if (!forkUpdaterActive) {
      return
    }
    void forkUpdater.download()
    return
  }
  updater.downloadUpdate()
}

export function quitAndInstall(trigger: UpdateInstallTrigger = 'manual'): QuitAndInstallAdmission {
  if (forkUpdater) {
    if (!forkUpdaterActive) {
      return { accepted: false, reason: 'unsupported-install' }
    }
    // The fork install is asynchronous; a start failure reaches the waiting window as an abort event.
    void forkUpdater.install(trigger).then((started) => {
      if (!started) {
        updater.fork.notifyQuitAndInstallAborted()
      }
    })
    return { accepted: true }
  }
  return updater.quitAndInstall(trigger)
}

export function getInstallReadiness(expectedVersion?: string): InstallReadiness {
  if (forkUpdater) {
    if (!forkUpdaterActive) {
      return { ok: false, reason: 'unsupported-install' }
    }
    // The native updater never downloads here; the fork publishes its own downloaded status.
    const status = updater.getUpdateStatus()
    if (
      status.state !== 'downloaded' ||
      (expectedVersion !== undefined && status.version !== expectedVersion)
    ) {
      return { ok: false, reason: 'version-mismatch' }
    }
    return wslMoveInstallHold() ? { ok: false, reason: 'wsl-move-hold' } : { ok: true }
  }
  return updater.getInstallReadiness(expectedVersion)
}

export function snoozeRequiredUpdate(): Promise<void> {
  return updater.snoozeRequiredUpdate()
}

export function isQuittingForUpdate(): boolean {
  return updater.isQuittingForUpdate()
}

export function isNativeUpdateInstallUnderWay(): boolean {
  return updater.isNativeUpdateInstallUnderWay()
}

export function applyTeamPolicyBeforeQuit(): void {
  updater.applyTeamPolicyBeforeQuit()
}

export async function getLinuxPackageInstallInstructions(): Promise<LinuxPackageInstallInstructions> {
  return updater.getLinuxPackageInstallInstructions()
}

export async function showLinuxPackage(): Promise<void> {
  return updater.showLinuxPackage()
}

export async function listAvailableReleaseBuilds(
  channel: ReleaseChannel,
  options?: ReleaseBuildListOptions
): Promise<ReleaseBuild[]> {
  return updater.listAvailableReleaseBuilds(channel, options)
}

export function dismissNudge(): void {
  updater.dismissNudge()
}

export function dismissAvailableUpdate(): void {
  updater.dismissAvailableUpdate()
}

export function setupAutoUpdater(
  mainWindow: BrowserWindow | null,
  opts?: UpdaterSetupOptions
): void {
  updater.setupAutoUpdater(mainWindow, opts)
  if (forkUpdater && mainWindow) {
    forkUpdaterActive = true
    automaticDownloads = opts?.getAutomaticUpdates ?? (() => true)
    startForkUpdateChecks(forkUpdater, () => opts?.getAutomaticUpdateMode?.() !== 'off')
  }
}
