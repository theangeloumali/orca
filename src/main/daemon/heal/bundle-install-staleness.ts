import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'

// An in-place update creates a new app.asar; birthtime, unlike ctime, ignores later chmod and xattr edits.
const INSTALL_MARGIN_MS = 5_000

export type BundleInstallStalenessDeps = {
  isPackaged: () => boolean
  resourcesPath: () => string | undefined
  statBirthtimeMs: (path: string) => Promise<number>
}

const REAL_DEPS: BundleInstallStalenessDeps = {
  isPackaged: () => getAppEnvironment().isPackaged(),
  resourcesPath: () => process.resourcesPath,
  statBirthtimeMs: async (path) => (await stat(path)).birthtimeMs
}

async function readBundleInstalledAtMs(deps: BundleInstallStalenessDeps): Promise<number | null> {
  // A test cannot update the app in place, so it names the install time the launch reads.
  const e2eInstalledAt =
    import.meta.env.MODE === 'e2e' && process.env.ORCA_E2E_BUNDLE_INSTALLED_AT_MS
  if (e2eInstalledAt && Number.isFinite(Number(e2eInstalledAt))) {
    return Number(e2eInstalledAt)
  }
  const resourcesPath = deps.resourcesPath()
  if (!deps.isPackaged() || !resourcesPath) {
    return null
  }
  try {
    return await deps.statBirthtimeMs(join(resourcesPath, 'app.asar'))
  } catch {
    return null
  }
}

/** Fork builds share one version string, so only the install time shows the daemon predates this bundle. */
export async function isDaemonOlderThanBundleInstall(
  daemonStartedAtMs: number | null,
  deps: BundleInstallStalenessDeps = REAL_DEPS
): Promise<boolean> {
  if (daemonStartedAtMs === null) {
    return false
  }
  const installedAtMs = await readBundleInstalledAtMs(deps)
  return installedAtMs !== null && daemonStartedAtMs < installedAtMs - INSTALL_MARGIN_MS
}
