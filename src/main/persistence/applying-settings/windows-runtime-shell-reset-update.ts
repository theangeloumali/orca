import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import { normalizeGlobalWindowsRuntimeDefault } from '../../../shared/execution-host/project-runtime-preference'
import { isWslShellName } from '../../../shared/shell/launch/local-windows-terminal-runtime'

/** Every writer passes here: moving the default from WSL to the host also drops a wsl.exe terminal shell. */
export function applyWindowsRuntimeShellReset(
  current: GlobalSettings,
  requested: Partial<GlobalSettings>,
  updates: Partial<GlobalSettings>
): void {
  if (
    process.platform !== 'win32' ||
    'terminalWindowsShell' in requested ||
    !('localWindowsRuntimeDefault' in requested) ||
    normalizeGlobalWindowsRuntimeDefault(requested.localWindowsRuntimeDefault).kind !==
      'windows-host' ||
    normalizeGlobalWindowsRuntimeDefault(current.localWindowsRuntimeDefault).kind !== 'wsl' ||
    !isWslShellName(current.terminalWindowsShell)
  ) {
    return
  }
  updates.terminalWindowsShell = 'powershell.exe'
}
