import { beforeEach, describe, expect, it, vi } from 'vitest'

const { setWslRuntimeInUseProbe } = vi.hoisted(() => ({ setWslRuntimeInUseProbe: vi.fn() }))

vi.mock('electron', () => ({
  app: { getVersion: () => '0.0.0', getPath: () => '/tmp', isPackaged: false, once: vi.fn() },
  nativeTheme: {},
  shell: {},
  webContents: {}
}))
vi.mock('../git/command-runner/hosted-cli/default-wsl-cli-fallback', () => ({
  setWslRuntimeInUseProbe
}))
vi.mock('../codex/app-server/shared-servers/codex-shared-server-rollout', () => ({
  initializeSharedCodexServerRollout: vi.fn(async () => {})
}))
vi.mock('../core-desktop/desktop-core-composition', () => ({
  composeDesktopCore: vi.fn(async () => {})
}))

import { initializeReadyRuntimeServices } from './main-process-ready-runtime'
import { mainProcessState } from './main-process-state'

function storeWith(
  localWindowsRuntimeDefault: { kind: 'windows-host' } | { kind: 'wsl'; distro: string }
) {
  return {
    getSettings: () => ({ localWindowsRuntimeDefault, localAccountRuntime: 'host' }),
    getProjects: () => [
      {
        id: 'p1',
        displayName: 'p1',
        sourceRepoIds: ['r1'],
        localWindowsRuntimePreference: undefined
      }
    ],
    getRepos: () => [],
    getAllWorktreeMeta: () => ({}),
    getFolderWorkspaces: () => [],
    onSettingsChanged: () => () => {}
  }
}

describe('initializeReadyRuntimeServices', () => {
  beforeEach(() => {
    setWslRuntimeInUseProbe.mockClear()
  })

  it('registers a probe that reads the live store', async () => {
    const store = storeWith({ kind: 'windows-host' })
    Object.assign(mainProcessState, { store })
    await initializeReadyRuntimeServices()

    expect(setWslRuntimeInUseProbe).toHaveBeenCalledOnce()
    const probe: () => boolean = setWslRuntimeInUseProbe.mock.calls[0][0]
    expect(probe()).toBe(false)
    store.getSettings = () => ({
      localWindowsRuntimeDefault: { kind: 'wsl', distro: 'Ubuntu' },
      localAccountRuntime: 'host'
    })
    expect(probe()).toBe(true)
  })
})
