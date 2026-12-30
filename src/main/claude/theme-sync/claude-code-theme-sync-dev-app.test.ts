import { expect, it, vi } from 'vitest'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import { startClaudeCodeThemeSync } from './claude-code-theme-sync-schedule'
import type * as ClaudeCodeThemeSync from './claude-code-theme-sync'

const { syncConfigDirs } = vi.hoisted(() => ({
  syncConfigDirs: vi.fn<typeof ClaudeCodeThemeSync.syncClaudeCodeThemeConfigDirs>(async () => ({
    replaced: [],
    restorePending: false
  }))
}))

vi.mock('#shared/fork/orca-dev-app-flag', () => ({ IS_ORCA_DEV_APP: true }))
vi.mock('./claude-code-theme-sync', async (original) => ({
  ...(await original<typeof ClaudeCodeThemeSync>()),
  syncClaudeCodeThemeConfigDirs: syncConfigDirs
}))

it('gives back what Orca Dev replaced and never sets a theme in the shared Claude settings', async () => {
  const settings: GlobalSettings = {
    ...getDefaultSettings('/home/me'),
    claudeCodeThemeSync: true
  }
  let changeSettings = (_updates: Partial<GlobalSettings>): void => {}
  vi.useFakeTimers()
  startClaudeCodeThemeSync({
    getSettings: () => settings,
    onSettingsChanged: (listener) => {
      changeSettings = listener
    },
    systemPrefersDark: () => true,
    onSystemThemeChanged: () => {},
    onAppFocused: () => {},
    userDataPath: '/data/orca-dev-app'
  })
  settings.terminalThemeDark = 'Dracula'
  changeSettings({ terminalThemeDark: 'Dracula' })
  await vi.advanceTimersByTimeAsync(1_000)
  vi.useRealTimers()

  expect(syncConfigDirs).toHaveBeenCalled()
  for (const [target, owner] of syncConfigDirs.mock.calls) {
    expect(target).toMatchObject({ enabled: false })
    expect(owner).toBe('/data/orca-dev-app')
  }
})
