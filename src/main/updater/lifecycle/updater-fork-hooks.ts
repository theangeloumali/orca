import type { UpdateCheckOptions, UpdateStatus } from '#shared/updater/update-status-types'
import { updaterCodedMessage } from '#shared/updater/updater-failure-copy'
import type { UpdaterCollaborators } from '../updater-collaborators'
import type { RemoteUpdateActions } from './remote-server-updates'
import type { UpdateInstallTrigger } from './updater-state'
import { wslMoveInstallHold } from './updater-wsl-move-install-hold'
import { resolveWindowsUpdateInstallDirectory } from './windows-update-install-directory'

type ForkRemoteUpdateRoutes = {
  isActive: () => boolean
  check: () => void
  download: () => void
  install: (trigger: UpdateInstallTrigger) => void
}

export class UpdaterForkHooks {
  private windowsInstallDirectory: string | undefined
  private forkRemoteUpdateRoutes: ForkRemoteUpdateRoutes | undefined

  constructor(
    private readonly updater: Pick<
      UpdaterCollaborators,
      'status' | 'handoff' | 'preparation' | 'checks' | 'downloads' | 'installs'
    >
  ) {}

  routeRemoteUpdatesToFork(routes: ForkRemoteUpdateRoutes): void {
    this.forkRemoteUpdateRoutes = routes
  }

  canServeRemoteUpdates(): boolean {
    return this.forkRemoteUpdateRoutes?.isActive() ?? true
  }

  remoteUpdateActions(): RemoteUpdateActions {
    const { checks, downloads, installs } = this.updater
    return {
      checks: {
        checkFromMenu: (options) => {
          if (this.forkRemoteUpdateRoutes && isLatestReleaseCheck(options)) {
            this.forkRemoteUpdateRoutes.check()
            return
          }
          checks.checkFromMenu(options)
        }
      },
      downloads: {
        download: () => {
          if (this.forkRemoteUpdateRoutes) {
            this.forkRemoteUpdateRoutes.download()
            return
          }
          downloads.download()
        }
      },
      installs: {
        request: (trigger) => {
          if (this.forkRemoteUpdateRoutes) {
            this.forkRemoteUpdateRoutes.install(trigger)
            return { accepted: true }
          }
          return installs.request(trigger)
        },
        selfInstallablePackageType: () => installs.selfInstallablePackageType()
      }
    }
  }

  rememberWindowsInstallDirectory(): string | undefined {
    this.windowsInstallDirectory = resolveWindowsUpdateInstallDirectory(
      process.platform,
      process.execPath
    )
    return this.windowsInstallDirectory
  }

  getWindowsInstallDirectory(): string | undefined {
    return this.windowsInstallDirectory
  }

  publishExternalStatus(status: UpdateStatus): void {
    this.updater.status.send(status, { force: true })
  }

  async prepareForkInstall(trigger: UpdateInstallTrigger): Promise<void> {
    const { preparation, status } = this.updater
    refuseDuringWslMove()
    await preparation.runBeforeQuitCleanup()
    if (
      trigger !== 'manual' &&
      !(await preparation.prepareRenderer(status.pendingInstallVersion()))
    ) {
      throw new Error(updaterCodedMessage('automaticInstallCheckpointFailed').message)
    }
    refuseDuringWslMove()
  }

  releasePreparedWindow(): void {
    this.updater.handoff.reset()
  }

  notifyQuitAndInstallAborted(): void {
    this.updater.status.notifyWindow('updater:quitAndInstallAborted')
  }
}

function refuseDuringWslMove(): void {
  const hold = wslMoveInstallHold()
  if (hold) {
    throw new Error(hold.message)
  }
}

function isLatestReleaseCheck(options: UpdateCheckOptions | undefined): boolean {
  return !options?.targetTag && !options?.localBuild && !options?.includePerfPrerelease
}
