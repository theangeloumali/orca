import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ORCAD_ARTIFACTS_ALTERED_MESSAGE,
  ORCAD_PREFLIGHT_MISMATCH_MESSAGE
} from '#shared/remote-runtime/orcad-distribution/orcad-profile-preflight'
import { SshConnection } from '../../ssh/connection/ssh-connection'
import { getRemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import type { OrcadSlotOptions } from '../activation/orcad-recovery-slot'

const { installOrcadSlot, preflightInstalledOrcad } = vi.hoisted(() => ({
  installOrcadSlot: vi.fn(),
  preflightInstalledOrcad: vi.fn()
}))

vi.mock('./orcad-bun-deploy', () => ({ installOrcadSlot }))
vi.mock('./orcad-bun-offer', () => ({
  readOrcadBunOffer: async () => null,
  slotVersion: async () => 'server-build'
}))
vi.mock('./orcad-runtime-target', () => ({ resolveOrcadRuntimeTarget: async () => 'linux-x64' }))
vi.mock('../install/orcad-remote-preflight', () => ({ preflightInstalledOrcad }))
vi.mock('../activation/orcad-launch-failure', () => ({ isOrcadLaunchFailure: () => true }))
vi.mock('../activation/orcad-recovery-slot', () => ({
  orcadSlotDir: () => '/slot',
  slotLiveness: async () => 'DEAD'
}))
vi.mock('../../orcad/artifact-slots/orcad-artifact-materializer', () => ({
  materializeOrcadArtifact: async () => '/local-server-files'
}))

const target = {
  id: 'host',
  label: 'build host',
  host: 'build-host',
  port: 22,
  username: 'me'
}
const identity = { version: 'server-build', remoteDir: '/slot', buildHash: 'hash' }

async function repairOnAlteredHost(): Promise<boolean> {
  const { repairAlteredOrcadSlot } = await import('./orcad-altered-slot-repair')
  preflightInstalledOrcad.mockRejectedValue(new Error(ORCAD_PREFLIGHT_MISMATCH_MESSAGE))
  const options: OrcadSlotOptions = {
    conn: new SshConnection(target, { onStateChange: () => {} }),
    host: getRemoteHostPlatform('linux-x64'),
    remoteHome: '/home/me',
    nodePath: '/usr/bin/node',
    userDataDir: '/home/me/.orca',
    bindHost: '127.0.0.1',
    port: 6768
  }
  return repairAlteredOrcadSlot(options, identity, new Error(ORCAD_ARTIFACTS_ALTERED_MESSAGE))
}

describe('repairing altered server files', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
    vi.clearAllMocks()
  })

  it('leaves the host alone in Orca Dev, because only the released Orca puts servers on hosts', async () => {
    vi.stubGlobal('ORCA_FORK_DEV_APP', true)
    vi.resetModules()

    await expect(repairOnAlteredHost()).resolves.toBe(false)
    expect(preflightInstalledOrcad).not.toHaveBeenCalled()
    expect(installOrcadSlot).not.toHaveBeenCalled()
  })

  it('installs the files again in the released app', async () => {
    await expect(repairOnAlteredHost()).resolves.toBe(true)
    expect(installOrcadSlot).toHaveBeenCalledTimes(1)
  })
})
