import { closeTestStores, createStore, testState } from '../persistence-test-harness'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { rmSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'

vi.mock('electron', () => ({
  app: { getPath: () => testState.dir },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (plaintext: string) => Buffer.from(plaintext, 'utf-8'),
    decryptString: (ciphertext: Buffer) => ciphertext.toString('utf-8')
  }
}))

vi.mock('../../telemetry/client', () => ({ track: vi.fn() }))

const GIT_BASH = 'C:\\Program Files\\Git\\bin\\bash.exe'
const WSL_DEFAULT: GlobalSettings['localWindowsRuntimeDefault'] = { kind: 'wsl', distro: 'Ubuntu' }
const WINDOWS_HOST: GlobalSettings['localWindowsRuntimeDefault'] = { kind: 'windows-host' }

async function storeWith(settings: Partial<GlobalSettings>, platform: NodeJS.Platform) {
  const store = await createStore()
  store.updateSettings(settings)
  vi.spyOn(process, 'platform', 'get').mockReturnValue(platform)
  return store
}

describe('terminal shell reset when the Windows runtime default moves to the host', () => {
  beforeEach(() => {
    testState.dir = mkdtempSync(join(tmpdir(), 'orca-shell-reset-'))
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await closeTestStores()
    rmSync(testState.dir, { recursive: true, force: true })
  })

  it.each(['wsl.exe', 'wsl', 'C:\\Windows\\System32\\wsl.exe'])(
    'resets a %s terminal shell to powershell.exe',
    async (shell) => {
      const store = await storeWith(
        { localWindowsRuntimeDefault: WSL_DEFAULT, terminalWindowsShell: shell },
        'win32'
      )
      store.updateSettings({ localWindowsRuntimeDefault: WINDOWS_HOST })
      expect(store.getSettings()).toMatchObject({
        localWindowsRuntimeDefault: WINDOWS_HOST,
        terminalWindowsShell: 'powershell.exe'
      })
    }
  )

  it('keeps a Git Bash terminal shell', async () => {
    const store = await storeWith(
      { localWindowsRuntimeDefault: WSL_DEFAULT, terminalWindowsShell: GIT_BASH },
      'win32'
    )
    store.updateSettings({ localWindowsRuntimeDefault: WINDOWS_HOST })
    expect(store.getSettings().terminalWindowsShell).toBe(GIT_BASH)
  })

  it('lets a terminalWindowsShell in the same patch win', async () => {
    const store = await storeWith(
      { localWindowsRuntimeDefault: WSL_DEFAULT, terminalWindowsShell: 'wsl.exe' },
      'win32'
    )
    store.updateSettings({
      localWindowsRuntimeDefault: WINDOWS_HOST,
      terminalWindowsShell: 'cmd.exe'
    })
    expect(store.getSettings().terminalWindowsShell).toBe('cmd.exe')
  })

  it('leaves the shell alone off Windows', async () => {
    const store = await storeWith(
      { localWindowsRuntimeDefault: WSL_DEFAULT, terminalWindowsShell: 'wsl.exe' },
      'darwin'
    )
    store.updateSettings({ localWindowsRuntimeDefault: WINDOWS_HOST })
    expect(store.getSettings().terminalWindowsShell).toBe('wsl.exe')
  })

  it('keeps a deliberate wsl.exe shell when the default was already the Windows host', async () => {
    const store = await storeWith(
      { localWindowsRuntimeDefault: WINDOWS_HOST, terminalWindowsShell: 'wsl.exe' },
      'win32'
    )
    store.updateSettings({ localWindowsRuntimeDefault: WINDOWS_HOST })
    expect(store.getSettings().terminalWindowsShell).toBe('wsl.exe')
  })

  it('does not touch the shell when the default moves to WSL', async () => {
    const store = await storeWith({ terminalWindowsShell: 'wsl.exe' }, 'win32')
    store.updateSettings({ localWindowsRuntimeDefault: WSL_DEFAULT })
    expect(store.getSettings().terminalWindowsShell).toBe('wsl.exe')
  })
})
