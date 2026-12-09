import { describe, expect, it } from 'vitest'
import { planGlobalSwitchToWindows } from './wsl-drive-runtime-global-switch'

function planWithShell(terminalWindowsShell: string) {
  return planGlobalSwitchToWindows({
    projects: [],
    repos: [],
    worktreePathsByRepo: {},
    settings: {
      localWindowsRuntimeDefault: { kind: 'wsl', distro: 'Ubuntu' },
      terminalWindowsShell
    }
  })
}

describe('planGlobalSwitchToWindows terminal shell', () => {
  it('global switch resets wsl.exe shell to powershell.exe', () => {
    expect(planWithShell('wsl.exe')?.settings.terminalWindowsShell).toBe('powershell.exe')
  })

  it.each(['bash.exe', 'cmd.exe', 'pwsh.exe', 'powershell.exe'])(
    'global switch keeps %s',
    (shell) => {
      expect(planWithShell(shell)?.settings).not.toHaveProperty('terminalWindowsShell')
    }
  )

  it.each(['wsl', 'C:\\Windows\\System32\\wsl.exe'])('global switch resets %s', (shell) => {
    expect(planWithShell(shell)?.settings.terminalWindowsShell).toBe('powershell.exe')
  })

  it('global switch keeps git-bash', () => {
    const gitBash = 'C:\\Program Files\\Git\\bin\\bash.exe'
    expect(planWithShell(gitBash)?.settings).not.toHaveProperty('terminalWindowsShell')
  })
})
