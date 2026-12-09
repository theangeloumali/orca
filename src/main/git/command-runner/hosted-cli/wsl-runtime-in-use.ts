import { resolveLocalAccountRuntimeTarget } from '../../../../shared/agent-accounts/local-account-runtime'
import { normalizeGlobalWindowsRuntimeDefault } from '../../../../shared/execution-host/project-runtime-preference'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { wslDistroOf, type AskProject } from '../../../../shared/wsl-move/wsl-drive-runtime-ask'

type WslRuntimeInUseStore = {
  getProjects: () => readonly AskProject[]
  getSettings: () => Pick<
    GlobalSettings,
    'localWindowsRuntimeDefault' | 'localAccountRuntime' | 'localAccountWslDistro'
  >
}

/** Whether any project, or the agent account, still resolves to WSL on this Windows machine. */
export function isAnyWslRuntimeInUse(store: WslRuntimeInUseStore): boolean {
  const settings = store.getSettings()
  if (resolveLocalAccountRuntimeTarget(settings, 'win32').runtime === 'wsl') {
    return true
  }
  const globalDefault = normalizeGlobalWindowsRuntimeDefault(settings.localWindowsRuntimeDefault)
  return store.getProjects().some((project) => wslDistroOf(project, globalDefault) !== undefined)
}
