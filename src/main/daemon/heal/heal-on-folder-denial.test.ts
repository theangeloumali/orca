import { describe, expect, it, vi } from 'vitest'

vi.mock('./terminal-service-heal', () => ({
  healTerminalService: vi.fn(),
  terminalServiceHealBlockedReason: vi.fn()
}))
vi.mock('../permissions/daemon-folder-access-probe', () => ({
  probeFolderAccessForFreshDaemon: vi.fn()
}))

import {
  healTerminalServiceOnFolderDenial,
  type FolderDenialHealDeps
} from './heal-on-folder-denial'

const CWD = '/Users/me/Documents/project'
const DENYING_PID = 4242
const stillDenied = () => true

function fakeDeps(probe: FolderDenialHealDeps['probe']) {
  return {
    blockedReason: vi.fn<FolderDenialHealDeps['blockedReason']>(() => null),
    probe: vi.fn(probe),
    heal: vi.fn<FolderDenialHealDeps['heal']>(async () => ({
      status: 'healed',
      restartedTerminals: 2
    }))
  } satisfies FolderDenialHealDeps
}

describe('healTerminalServiceOnFolderDenial', () => {
  it('heals when a fresh terminal service could read the folder', async () => {
    const deps = fakeDeps(async () => 'ok')
    await expect(
      healTerminalServiceOnFolderDenial(CWD, DENYING_PID, stillDenied, deps)
    ).resolves.toEqual({
      status: 'healed',
      restartedTerminals: 2
    })
    expect(deps.probe).toHaveBeenCalledWith(CWD)
    expect(deps.heal).toHaveBeenCalledWith('folder_access_denied', {
      expectedDaemonPid: DENYING_PID,
      stillNeeded: stillDenied
    })
  })

  it('leaves the current service alone when nothing says which one denied the folder', async () => {
    const deps = fakeDeps(async () => 'ok')
    await expect(
      healTerminalServiceOnFolderDenial(CWD, undefined, stillDenied, deps)
    ).resolves.toEqual({
      status: 'skipped',
      reason: 'no_service'
    })
    expect(deps.probe).not.toHaveBeenCalled()
    expect(deps.heal).not.toHaveBeenCalled()
  })

  it('skips the probe when no heal could run now anyway', async () => {
    const deps = fakeDeps(async () => 'ok')
    deps.blockedReason.mockReturnValue('rate_limited')
    await expect(
      healTerminalServiceOnFolderDenial(CWD, DENYING_PID, stillDenied, deps)
    ).resolves.toEqual({
      status: 'skipped',
      reason: 'rate_limited'
    })
    expect(deps.blockedReason).toHaveBeenCalledWith('folder_access_denied')
    expect(deps.probe).not.toHaveBeenCalled()
    expect(deps.heal).not.toHaveBeenCalled()
  })

  it.each(['denied', 'missing', 'other', 'unknown'] as const)(
    'keeps the Fix notice when a fresh service probe says %s',
    async (outcome) => {
      const deps = fakeDeps(async () => outcome)
      await expect(
        healTerminalServiceOnFolderDenial(CWD, DENYING_PID, stillDenied, deps)
      ).resolves.toEqual({
        status: 'skipped',
        reason: 'fresh_service_also_denied'
      })
      expect(deps.heal).not.toHaveBeenCalled()
    }
  )

  it('treats a probe that throws as also denied', async () => {
    const deps = fakeDeps(async () => {
      throw new Error('helper spawn failed')
    })
    await expect(
      healTerminalServiceOnFolderDenial(CWD, DENYING_PID, stillDenied, deps)
    ).resolves.toEqual({
      status: 'skipped',
      reason: 'fresh_service_also_denied'
    })
    expect(deps.heal).not.toHaveBeenCalled()
  })
})
