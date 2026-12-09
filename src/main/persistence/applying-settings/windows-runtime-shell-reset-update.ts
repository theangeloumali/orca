import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import { normalizeGlobalWindowsRuntimeDefault } from '../../../shared/execution-host/project-runtime-preference'
import { terminalShellResetForWindowsRuntime } from '../../../shared/wsl-move/windows-runtime-terminal-shell-reset'

/** Every writer passes here: moving the default from WSL to the host also drops a wsl.exe terminal shell. */
export function applyWindowsRuntimeShellReset(
  current: GlobalSettings,
  requested: Partial<GlobalSettings>,
  updates: Partial<GlobalSettings>,
  platform: NodeJS.Platform = process.platform
): void {
  if (
    platform !== 'win32' ||
    'terminalWindowsShell' in requested ||
    !('localWindowsRuntimeDefault' in requested) ||
    normalizeGlobalWindowsRuntimeDefault(requested.localWindowsRuntimeDefault).kind !==
      'windows-host' ||
    normalizeGlobalWindowsRuntimeDefault(current.localWindowsRuntimeDefault).kind !== 'wsl'
  ) {
    return
  }
  Object.assign(updates, terminalShellResetForWindowsRuntime(current))
}
