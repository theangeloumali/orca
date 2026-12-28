import { describe, expect, it } from 'vitest'
import type { LocalWindowsRuntimePreference } from '../execution-host/project-runtime-preference'
import { localWorkspacePaths, projectRunsInWsl } from './wsl-drive-runtime-global-switch'

function project(id: string, preference?: LocalWindowsRuntimePreference) {
  return {
    id,
    displayName: id,
    sourceRepoIds: [`${id}-repo`],
    localWindowsRuntimePreference: preference
  }
}

function repo(id: string, path: string) {
  return { id: `${id}-repo`, path, connectionId: null }
}

describe('projectRunsInWsl', () => {
  const share = '\\\\wsl.localhost\\Debian\\home\\me\\app'
  const wslDefault = { kind: 'wsl' as const, distro: 'Ubuntu' }
  const hostDefault = { kind: 'windows-host' as const }

  it('follows a WSL share path when no runtime is saved, whatever the default', () => {
    expect(projectRunsInWsl(project('p'), ['C:\\src\\p', share], hostDefault)).toBe(true)
  })

  it('lets a saved runtime override the paths, then falls back to the default', () => {
    const pinned = project('p', { kind: 'windows-host' })
    expect(projectRunsInWsl(pinned, [share], wslDefault)).toBe(false)
    expect(projectRunsInWsl(project('p'), ['C:\\src\\p'], wslDefault)).toBe(true)
    expect(projectRunsInWsl(project('p'), ['C:\\src\\p'], hostDefault)).toBe(false)
  })
})

describe('localWorkspacePaths', () => {
  it('lists each local repo with its worktrees and skips repos on another host', () => {
    const remote = { id: 'p-repo2', path: '/srv/p', connectionId: 'ssh-1' }
    const owner = { ...project('p'), sourceRepoIds: ['p-repo', 'p-repo2'] }
    const reposById = new Map([repo('p', 'C:\\src\\p'), remote].map((entry) => [entry.id, entry]))
    expect(
      localWorkspacePaths(owner, reposById, { 'p-repo': ['C:\\wt\\a'], 'p-repo2': ['/wt'] })
    ).toEqual(['C:\\src\\p', 'C:\\wt\\a'])
  })
})
