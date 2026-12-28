import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  defaultWslCliDistroAsync: vi.fn(async (): Promise<string | null> => 'Ubuntu'),
  resolveCommand: vi.fn(() => ({ binary: 'wsl.exe' })),
  blockedWslDistroForExec: vi.fn(async () => null)
}))

vi.mock('../host-routing/wsl-command-resolution', () => ({
  defaultWslCliDistro: vi.fn(() => 'Ubuntu'),
  defaultWslCliDistroAsync: mocks.defaultWslCliDistroAsync,
  resolveCommand: mocks.resolveCommand
}))
vi.mock('../../../wsl/discovery/wsl-background-exec-gate', () => ({
  blockedWslDistroForExec: mocks.blockedWslDistroForExec
}))

import { resolveDefaultWslCliFallback, setWslRuntimeInUseProbe } from './default-wsl-cli-fallback'

afterEach(() => {
  setWslRuntimeInUseProbe(() => true)
  vi.clearAllMocks()
})

describe('resolveDefaultWslCliFallback', () => {
  it('falls back to distro while a WSL runtime exists', async () => {
    setWslRuntimeInUseProbe(() => true)
    const resolved = await resolveDefaultWslCliFallback('gh', ['auth', 'status'])
    expect(resolved).toBe(mocks.resolveCommand.mock.results[0]?.value)
    expect(mocks.resolveCommand).toHaveBeenCalledWith('gh', ['auth', 'status'], undefined, 'Ubuntu')
  })

  it('reports missing host gh when no WSL runtime remains', async () => {
    setWslRuntimeInUseProbe(() => false)
    expect(await resolveDefaultWslCliFallback('gh', ['auth', 'status'])).toBeNull()
    // The distro is never probed or woken for a user who has left WSL.
    expect(mocks.defaultWslCliDistroAsync).not.toHaveBeenCalled()
    expect(mocks.resolveCommand).not.toHaveBeenCalled()
  })
})
