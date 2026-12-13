import { describe, expect, it, vi } from 'vitest'

vi.mock('./terminal-service-heal', () => ({ healTerminalService: vi.fn() }))
vi.mock('../permissions/daemon-folder-access-probe', () => ({
  probeFolderAccessForFreshDaemon: vi.fn()
}))

import {
  healTerminalServiceOnFolderDenial,
  type FolderDenialHealDeps
} from './heal-on-folder-denial'

const CWD = '/Users/me/Documents/project'

function fakeDeps(probe: FolderDenialHealDeps['probe']) {
  return {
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
    await expect(healTerminalServiceOnFolderDenial(CWD, deps)).resolves.toEqual({
      status: 'healed',
      restartedTerminals: 2
    })
    expect(deps.probe).toHaveBeenCalledWith(CWD)
    expect(deps.heal).toHaveBeenCalledWith('folder_access_denied')
  })

  it.each(['denied', 'missing', 'other', 'unknown'] as const)(
    'keeps the Fix notice when a fresh service probe says %s',
    async (outcome) => {
      const deps = fakeDeps(async () => outcome)
      await expect(healTerminalServiceOnFolderDenial(CWD, deps)).resolves.toEqual({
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
    await expect(healTerminalServiceOnFolderDenial(CWD, deps)).resolves.toEqual({
      status: 'skipped',
      reason: 'fresh_service_also_denied'
    })
    expect(deps.heal).not.toHaveBeenCalled()
  })
})
