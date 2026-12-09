import { describe, expect, it } from 'vitest'
import type { LocalWindowsRuntimePreference } from '../../../../shared/execution-host/project-runtime-preference'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import type { FolderWorkspace } from '../../../../shared/folder-workspaces/folder-workspace-types'
import type { AskRepo } from '../../../../shared/wsl-move/wsl-drive-runtime-ask'
import { isAnyWslRuntimeInUse } from './wsl-runtime-in-use'

type ProbeSettings = Pick<
  GlobalSettings,
  'localWindowsRuntimeDefault' | 'localAccountRuntime' | 'localAccountWslDistro'
>

function probe(
  preferences: (LocalWindowsRuntimePreference | undefined)[],
  settings: Partial<ProbeSettings> = {},
  repos: (Pick<AskRepo, 'path'> & Partial<Pick<AskRepo, 'executionHostId'>>)[] = [],
  worktreeIds: string[] = [],
  folderWorkspaces: Pick<FolderWorkspace, 'folderPath' | 'projectId' | 'connectionId'>[] = []
): boolean {
  const projects = preferences.map((preference, index) => ({
    id: `p${index}`,
    displayName: `p${index}`,
    sourceRepoIds: [`r${index}`],
    localWindowsRuntimePreference: preference
  }))
  return isAnyWslRuntimeInUse({
    getProjects: () => projects,
    getAllWorktreeMeta: () => Object.fromEntries(worktreeIds.map((id) => [id, {}])),
    getFolderWorkspaces: () => folderWorkspaces,
    getRepos: () => repos.map((repo, index) => ({ id: `r${index}`, ...repo })),
    getSettings: () => ({
      localWindowsRuntimeDefault: { kind: 'windows-host' },
      localAccountRuntime: 'auto',
      localAccountWslDistro: null,
      ...settings
    })
  })
}

describe('isAnyWslRuntimeInUse', () => {
  it('is false when every project and the account run on Windows', () => {
    expect(probe([{ kind: 'windows-host' }, { kind: 'inherit-global' }, undefined])).toBe(false)
    expect(probe([], { localAccountRuntime: 'host' })).toBe(false)
  })

  it('is true while a project keeps WSL', () => {
    expect(probe([{ kind: 'windows-host' }, { kind: 'wsl', distro: 'Ubuntu' }])).toBe(true)
  })

  it('is true while a project inherits a WSL global default', () => {
    const settings = { localWindowsRuntimeDefault: { kind: 'wsl', distro: 'Ubuntu' } } as const
    expect(probe([{ kind: 'inherit-global' }], settings)).toBe(true)
  })

  it('is true while the account runtime is held in WSL, even with no projects', () => {
    expect(probe([], { localAccountRuntime: 'wsl', localAccountWslDistro: 'Ubuntu' })).toBe(true)
  })

  it.each(['\\\\wsl$\\Ubuntu\\home\\me\\app', '\\\\wsl.localhost\\Debian\\home\\me\\app'])(
    "is true while a project's repo lives in %s with no saved runtime",
    (path) => {
      expect(probe([undefined], {}, [{ path }])).toBe(true)
    }
  )

  it('is true while only a worktree of the project lives in a WSL share', () => {
    const repos = [{ path: 'C:\\code\\app' }]
    const worktreeIds = ['r0::\\\\wsl.localhost\\Ubuntu\\home\\me\\app-wt']
    expect(probe([undefined], {}, repos, worktreeIds)).toBe(true)
  })

  it('is false for a WSL-share repo whose project is saved on Windows', () => {
    const repos = [{ path: '\\\\wsl$\\Ubuntu\\app' }]
    expect(probe([{ kind: 'windows-host' }], {}, repos)).toBe(false)
  })

  it('ignores a WSL path owned by another execution host, and plain drive paths', () => {
    expect(probe([undefined], {}, [{ path: 'C:\\code\\app' }])).toBe(false)
    expect(
      probe([undefined], {}, [{ path: '\\\\wsl$\\Ubuntu\\app', executionHostId: 'ssh:box' }])
    ).toBe(false)
  })

  describe('folder workspaces', () => {
    it.each(['\\\\wsl$\\Ubuntu\\home\\me\\docs', '\\\\wsl.localhost\\Debian\\home\\me\\docs'])(
      'is true for a repo-less folder in %s',
      (folderPath) => {
        expect(probe([], {}, [], [], [{ folderPath }])).toBe(true)
      }
    )

    it('is false for a repo-less folder on a Windows drive', () => {
      expect(probe([], {}, [], [], [{ folderPath: 'C:\\docs' }])).toBe(false)
    })

    it('follows a WSL global default when no project places the folder', () => {
      const settings = {
        localWindowsRuntimeDefault: { kind: 'wsl', distro: 'Ubuntu' },
        localAccountRuntime: 'host'
      } as const
      expect(probe([], settings, [], [], [{ folderPath: 'C:\\docs' }])).toBe(true)
    })

    it("lets the folder's project pin it to Windows over a WSL-share path", () => {
      const folder = { folderPath: '\\\\wsl$\\Ubuntu\\docs', projectId: 'p0' }
      expect(probe([{ kind: 'windows-host' }], {}, [], [], [folder])).toBe(false)
    })

    it('ignores a folder owned by an SSH connection', () => {
      const folder = { folderPath: '\\\\wsl$\\Ubuntu\\docs', connectionId: 'box' }
      expect(probe([], {}, [], [], [folder])).toBe(false)
    })
  })

  it('is false once the account is on the host and the projects are pinned to Windows', () => {
    const settings = {
      localWindowsRuntimeDefault: { kind: 'wsl', distro: 'Ubuntu' },
      localAccountRuntime: 'host'
    } as const
    expect(probe([{ kind: 'windows-host' }], settings)).toBe(false)
  })
})
