import { describe, expect, it } from 'vitest'
import type { LocalWindowsRuntimePreference } from '../../../../shared/execution-host/project-runtime-preference'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { isAnyWslRuntimeInUse } from './wsl-runtime-in-use'

type ProbeSettings = Pick<
  GlobalSettings,
  'localWindowsRuntimeDefault' | 'localAccountRuntime' | 'localAccountWslDistro'
>

function probe(
  preferences: (LocalWindowsRuntimePreference | undefined)[],
  settings: Partial<ProbeSettings> = {}
): boolean {
  const projects = preferences.map((preference, index) => ({
    id: `p${index}`,
    displayName: `p${index}`,
    sourceRepoIds: [`r${index}`],
    localWindowsRuntimePreference: preference
  }))
  return isAnyWslRuntimeInUse({
    getProjects: () => projects,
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

  it('is false once the account is on the host and the projects are pinned to Windows', () => {
    const settings = {
      localWindowsRuntimeDefault: { kind: 'wsl', distro: 'Ubuntu' },
      localAccountRuntime: 'host'
    } as const
    expect(probe([{ kind: 'windows-host' }], settings)).toBe(false)
  })
})
