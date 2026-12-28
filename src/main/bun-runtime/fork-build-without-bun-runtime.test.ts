import { afterEach, describe, expect, it, vi } from 'vitest'

describe('Bun helper runtime in fork builds', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('is offered when the build is the original Orca', async () => {
    const { resolveBunAotTarget } = await import('./bun-aot-runtime-download')
    expect(resolveBunAotTarget('darwin', 'arm64')).toEqual({ platform: 'darwin', arch: 'arm64' })
  })

  it.each(['ORCA_FORK_BUILD', 'ORCA_FORK_DEV_APP'])(
    'is never offered in a build marked %s, whose helpers the original does not publish',
    async (buildMarker) => {
      vi.stubGlobal(buildMarker, true)
      const { resolveBunAotTarget } = await import('./bun-aot-runtime-download')
      expect(resolveBunAotTarget('darwin', 'arm64')).toBeNull()
      expect(resolveBunAotTarget('linux', 'x64')).toBeNull()
      expect(resolveBunAotTarget('win32', 'x64')).toBeNull()
    }
  )

  it('refuses an install asked for in Settings without downloading anything', async () => {
    vi.stubGlobal('ORCA_FORK_BUILD', true)
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const { BunAotRuntimeManager } = await import('./bun-aot-runtime-manager')
    const manager = new BunAotRuntimeManager('/nonexistent/orca-user-data', '1.4.324')
    expect((await manager.getStatus()).supported).toBe(false)
    expect((await manager.install()).state).toBe('unsupported')
    expect(fetch).not.toHaveBeenCalled()
  })
})
