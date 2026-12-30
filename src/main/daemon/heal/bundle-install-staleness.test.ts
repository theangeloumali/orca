import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  isDaemonOlderThanBundleInstall,
  type BundleInstallStalenessDeps
} from './bundle-install-staleness'

const INSTALLED_AT_MS = 1_700_000_000_000
const RESOURCES_PATH = '/Applications/Orca.app/Contents/Resources'

function packagedDeps(
  overrides: Partial<BundleInstallStalenessDeps> = {}
): BundleInstallStalenessDeps {
  return {
    isPackaged: () => true,
    resourcesPath: () => RESOURCES_PATH,
    statCtimeMs: vi.fn(async () => INSTALLED_AT_MS),
    ...overrides
  }
}

describe('isDaemonOlderThanBundleInstall', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('is stale when the daemon started more than 5 s before app.asar was installed', async () => {
    const deps = packagedDeps()
    await expect(isDaemonOlderThanBundleInstall(INSTALLED_AT_MS - 5_001, deps)).resolves.toBe(true)
    expect(deps.statCtimeMs).toHaveBeenCalledWith(join(RESOURCES_PATH, 'app.asar'))
  })

  it('is not stale inside the 5 s margin or after the install', async () => {
    const deps = packagedDeps()
    await expect(isDaemonOlderThanBundleInstall(INSTALLED_AT_MS - 5_000, deps)).resolves.toBe(false)
    await expect(isDaemonOlderThanBundleInstall(INSTALLED_AT_MS - 1_000, deps)).resolves.toBe(false)
    await expect(isDaemonOlderThanBundleInstall(INSTALLED_AT_MS + 1, deps)).resolves.toBe(false)
  })

  it('never calls a daemon with no recorded start time stale', async () => {
    await expect(isDaemonOlderThanBundleInstall(null, packagedDeps())).resolves.toBe(false)
  })

  it('is never stale in an unpackaged build', async () => {
    const deps = packagedDeps({ isPackaged: () => false })
    await expect(isDaemonOlderThanBundleInstall(0, deps)).resolves.toBe(false)
    expect(deps.statCtimeMs).not.toHaveBeenCalled()
  })

  it('is not stale when app.asar cannot be stat-ed', async () => {
    const deps = packagedDeps({
      statCtimeMs: async () => {
        throw new Error('ENOENT')
      }
    })
    await expect(isDaemonOlderThanBundleInstall(0, deps)).resolves.toBe(false)
  })

  it('is not stale when there is no resources path', async () => {
    const deps = packagedDeps({ resourcesPath: () => undefined })
    await expect(isDaemonOlderThanBundleInstall(0, deps)).resolves.toBe(false)
  })

  it('takes the install time from ORCA_E2E_BUNDLE_INSTALLED_AT_MS in e2e mode, packaged or not', async () => {
    vi.stubEnv('MODE', 'e2e')
    vi.stubEnv('ORCA_E2E_BUNDLE_INSTALLED_AT_MS', String(INSTALLED_AT_MS))
    const deps = packagedDeps({ isPackaged: () => false })
    await expect(isDaemonOlderThanBundleInstall(INSTALLED_AT_MS - 6_000, deps)).resolves.toBe(true)
    await expect(isDaemonOlderThanBundleInstall(INSTALLED_AT_MS - 4_000, deps)).resolves.toBe(false)
    expect(deps.statCtimeMs).not.toHaveBeenCalled()
  })

  it('ignores ORCA_E2E_BUNDLE_INSTALLED_AT_MS outside e2e mode', async () => {
    vi.stubEnv('MODE', 'production')
    vi.stubEnv('ORCA_E2E_BUNDLE_INSTALLED_AT_MS', String(INSTALLED_AT_MS))
    const unpackaged = packagedDeps({ isPackaged: () => false })
    await expect(isDaemonOlderThanBundleInstall(0, unpackaged)).resolves.toBe(false)

    const packaged = packagedDeps({ statCtimeMs: async () => 10_000 })
    await expect(isDaemonOlderThanBundleInstall(INSTALLED_AT_MS - 6_000, packaged)).resolves.toBe(
      false
    )
  })
})
