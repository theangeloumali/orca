import type { GlobalSettings } from '../settings/global-settings-types'
import { isWslShellName } from '../shell/launch/local-windows-terminal-runtime'

/** A wsl.exe terminal keeps opening WSL after the default flips to Windows; other shells are the user's own pick. */
export function terminalShellResetForWindowsRuntime(
  settings: Partial<Pick<GlobalSettings, 'terminalWindowsShell'>> | null | undefined
): Partial<Pick<GlobalSettings, 'terminalWindowsShell'>> {
  return isWslShellName(settings?.terminalWindowsShell)
    ? { terminalWindowsShell: 'powershell.exe' }
    : {}
}
