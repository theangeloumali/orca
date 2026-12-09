import { describe, expect, it } from 'vitest'
import { terminalShellResetForWindowsRuntime } from './windows-runtime-terminal-shell-reset'

describe('terminalShellResetForWindowsRuntime', () => {
  it.each(['wsl.exe', 'wsl', 'C:\\Windows\\System32\\wsl.exe'])('resets %s', (shell) => {
    expect(terminalShellResetForWindowsRuntime({ terminalWindowsShell: shell })).toEqual({
      terminalWindowsShell: 'powershell.exe'
    })
  })

  it.each(['bash.exe', 'cmd.exe', 'pwsh.exe', 'C:\\Program Files\\Git\\bin\\bash.exe'])(
    'keeps %s',
    (shell) => {
      expect(terminalShellResetForWindowsRuntime({ terminalWindowsShell: shell })).toEqual({})
    }
  )

  it('adds nothing when no shell is saved', () => {
    expect(terminalShellResetForWindowsRuntime(undefined)).toEqual({})
    expect(terminalShellResetForWindowsRuntime({})).toEqual({})
  })
})
