import { describe, expect, it } from 'vitest'
import { PROTECTED_SECRET_SLOT } from '../../main/credentials/protected-secret-persistence'
import { getDefaultUIState } from '../orca-profiles/constants'
import { SETTINGS_KEYS_NAMING_A_PATH } from '../wsl-move/wsl-move-ui-dispositions'
import { createGlobalSettingsFixture } from '../settings/global-settings-test-fixture'
import type { GlobalSettings } from '../settings/global-settings-types'
import { PAIRED_DESKTOP_ONLY_HOST_SETTING_KEYS } from '../settings/host-owned-settings'
import type { MatchableSettings } from '../rpc-contract/client-ui/client-settings-rpc-results'
import { readMatchableSettings } from './matchable-settings'
import { pairedComputerOf } from './paired-computer'
import { changedMatchedSettings, planSettingsMatch } from './settings-match-plan'

const LEAK = 'must-never-leave'
const defaults = createGlobalSettingsFixture()
const ui = getDefaultUIState()

function mainReply(overrides: Partial<MatchableSettings> = {}): MatchableSettings {
  return {
    settings: {},
    unset: [],
    sidebar: {},
    self: {},
    computers: {},
    copiesAnother: false,
    ...overrides
  }
}

function plan(
  main: MatchableSettings,
  own: Partial<GlobalSettings> = {},
  more: Partial<Parameters<typeof planSettingsMatch>[0]> = {}
) {
  return planSettingsMatch({
    main,
    mainId: 'm5',
    own: createGlobalSettingsFixture(own),
    ownSidebar: {},
    platform: 'darwin',
    hostIdByInstallation: new Map([
      ['m1max', 'local'],
      ['m5', 'runtime:m5-here'],
      ['msi', 'runtime:msi-here']
    ]),
    ...more
  })
}

describe('what the main computer sends', () => {
  it('never holds a secret, path, account, permission, command or environment value', () => {
    const secretKeys = Object.values(PROTECTED_SECRET_SLOT)
      .filter((slot) => slot.startsWith('settings.'))
      .map((slot) => slot.slice('settings.'.length))
    const privateKeys = [
      ...secretKeys,
      ...Object.keys(SETTINGS_KEYS_NAMING_A_PATH),
      ...PAIRED_DESKTOP_ONLY_HOST_SETTING_KEYS,
      'agentCliUpdateMode',
      'agentCmdOverrides',
      'agentDefaultArgs',
      'agentDefaultEnv',
      'agentPermissionDefault',
      'agentPermissionOverrides',
      'agentStatusHooksEnabled',
      'aiVaultSearch',
      'allowedUncHosts',
      'claudeManagedAccounts',
      'codexManagedAccounts',
      'httpProxyUrl',
      'mobilePairingConnectionMode',
      'mobilePairingCustomAddress',
      'nativeChatPermissionMode',
      'nativeChatShellEnvironmentVariables',
      'openInApplications',
      'pluginConsents',
      'terminalDefaultShell',
      'terminalQuickCommands',
      'workspaceCleanupPolicy',
      'aKeyAddedLater'
    ]
    const settings = {
      ...createGlobalSettingsFixture({ editorWordWrap: true }),
      ...Object.fromEntries(privateKeys.map((key) => [key, LEAK]))
    }
    const reply = readMatchableSettings({
      settings,
      ui: { ...ui, filterRepoIds: [LEAK], lastActiveRepoId: LEAK },
      environments: []
    })
    expect(JSON.stringify(reply)).not.toContain(LEAK)
    expect(reply.unset.filter((key) => privateKeys.includes(key))).toEqual([])
    expect(reply.settings.editorWordWrap).toBe(true)
  })

  it('keeps sound files and muted computers out of the notification choices', () => {
    const reply = readMatchableSettings({
      settings: createGlobalSettingsFixture({
        notifications: {
          ...defaults.notifications,
          terminalBell: true,
          customSoundId: 'custom',
          customSoundPath: LEAK,
          mutedNotificationSourceIds: [`runtime:${LEAK}`]
        }
      }),
      ui,
      environments: []
    })
    expect(JSON.stringify(reply)).not.toContain(LEAK)
    expect(reply.settings.notifications).toMatchObject({ terminalBell: true })
    expect(reply.settings.notifications).not.toHaveProperty('customSoundId')
  })
})

describe('fonts', () => {
  it('stay on each computer', () => {
    const reply = readMatchableSettings({
      settings: createGlobalSettingsFixture({
        terminalFontWeight: 500,
        terminalFontWeightBold: 900,
        editorFontWeight: 300
      }),
      ui,
      environments: []
    })
    const keys = [...Object.keys(reply.settings), ...reply.unset]
    expect(keys.filter((key) => /Font(Family|Weight)/.test(key))).toEqual([])
  })
})

describe('what a following computer accepts', () => {
  it('ignores an unlisted setting, a wrong type and an unsafe value', () => {
    const { settings } = plan(
      mainReply({
        settings: {
          workspaceDir: '/etc',
          agentPermissionDefault: 'full',
          artifactSharingEnabled: true,
          settingsMatchSource: 'someone-else',
          terminalFontSize: '14',
          leftSidebarTintOpacity: 40,
          appIcon: 'custom',
          deleteOrcaChatsWithWorkspace: true,
          theme: 'dark'
        },
        unset: ['workspaceDir', 'claudeManagedAccounts']
      }),
      { theme: 'light' }
    )
    expect(settings).toEqual({ theme: 'dark' })
  })

  it('turns off deleting chats with a workspace but never turns it on', () => {
    const off = mainReply({ settings: { deleteOrcaChatsWithWorkspace: false } })
    expect(plan(off, { deleteOrcaChatsWithWorkspace: true }).settings).toEqual({
      deleteOrcaChatsWithWorkspace: false
    })
  })

  it('returns to the default where the main computer has no saved choice', () => {
    const { settings } = plan(mainReply({ unset: ['unifiedSidebarView', 'terminalFontSize'] }), {
      unifiedSidebarView: { workspaces: false },
      terminalFontSize: 22
    })
    expect(settings).toStrictEqual({
      unifiedSidebarView: undefined,
      terminalFontSize: defaults.terminalFontSize
    })
  })

  it('keeps its own default agent when the main one does not run on Windows', () => {
    const main = mainReply({ settings: { defaultTuiAgent: 'claude-agent-teams' } })
    const own: Partial<GlobalSettings> = { defaultTuiAgent: 'claude' }
    expect(plan(main, own, { platform: 'win32' }).settings).toEqual({})
    expect(plan(main, own).settings).toEqual({ defaultTuiAgent: 'claude-agent-teams' })
  })

  it('changes notification choices without losing its own sound file or muted computers', () => {
    const own = {
      ...defaults.notifications,
      terminalBell: false,
      customSoundPath: '/Users/me/ding.wav',
      mutedNotificationSourceIds: ['runtime:nas' as const]
    }
    const main = mainReply({ settings: { notifications: { terminalBell: true, enabled: 'yes' } } })
    expect(plan(main, { notifications: own }).settings).toEqual({
      notifications: { ...own, terminalBell: true }
    })
  })

  it('puts each colour on the right computer although every computer numbers them differently', () => {
    const environments = [
      { id: 'msi-on-m5', name: 'MSI', installationId: 'msi' },
      { id: 'm1max-on-m5', name: 'M1 Max', installationId: 'm1max' },
      { id: 'never-seen', name: 'Old box' }
    ]
    const main = readMatchableSettings({
      settings: createGlobalSettingsFixture({
        hostSettingOverrides: {
          local: { color: '#14b8a6', displayLabel: 'M5 Max', sectionTint: 'strong' },
          'runtime:msi-on-m5': { color: '#ef4444' }
        }
      }),
      ui,
      environments
    })
    const { settings } = plan(main, {
      hostSettingOverrides: {
        local: { color: '#000000' },
        'runtime:msi-here': { terminalRemotePredictiveEcho: 'off' },
        'ssh:kept': { color: '#123456' }
      }
    })
    expect(settings.hostSettingOverrides).toEqual({
      local: { displayLabel: 'M1 Max' },
      'runtime:m5-here': { color: '#14b8a6', displayLabel: 'M5 Max', sectionTint: 'strong' },
      'runtime:msi-here': {
        color: '#ef4444',
        displayLabel: 'MSI',
        terminalRemotePredictiveEcho: 'off'
      },
      'ssh:kept': { color: '#123456' }
    })
  })

  it('copies a sidebar choice only when it changed on the main computer', () => {
    const sidebar = { sortBy: 'smart', hideSleepingWorkspaces: true, visibleWorkspaceHostIds: [] }
    const first = plan(mainReply({ sidebar }), {}, { ownSidebar: { sortBy: 'recent' } })
    expect(first.sidebar).toEqual({ sortBy: 'smart', hideSleepingWorkspaces: true })
    const seen = first.settings.settingsMatchSeen

    const quickLocalFilter = { sortBy: 'smart', hideSleepingWorkspaces: false } as const
    const unchanged = plan(
      mainReply({ sidebar }),
      { settingsMatchSeen: seen },
      { ownSidebar: quickLocalFilter }
    )
    expect(unchanged).toEqual({ settings: {}, sidebar: {} })

    const changed = plan(
      mainReply({ sidebar: { ...sidebar, sortBy: 'name' } }),
      { settingsMatchSeen: seen },
      { ownSidebar: quickLocalFilter }
    )
    expect(changed.sidebar).toEqual({ sortBy: 'name' })
  })
})

describe('keeping the computer awake', () => {
  const olderSwitchOn = { keepComputerAwakeWhileAgentsRun: true, computerAwakeMode: undefined }
  const main = readMatchableSettings({
    settings: createGlobalSettingsFixture(olderSwitchOn),
    ui,
    environments: []
  })

  it('stays on when the main computer has only the older switch', () => {
    const own = { keepComputerAwakeWhileAgentsRun: true, computerAwakeMode: 'auto' } as const
    expect(plan(main, own).settings).not.toHaveProperty('computerAwakeMode')
    expect(plan(main, olderSwitchOn).settings).not.toHaveProperty('computerAwakeMode')
  })

  it('turns on when only the main computer has it on', () => {
    const own = { keepComputerAwakeWhileAgentsRun: false, computerAwakeMode: undefined }
    expect(plan(main, own).settings).toMatchObject({ computerAwakeMode: 'auto' })
  })
})

describe('a computer id that two paired computers claim', () => {
  const claimed = [
    { id: 'real', name: 'M5 Max', installationId: 'm5' },
    { id: 'other', name: 'Not the M5', installationId: 'm5' },
    { id: 'msi-on-m5', name: 'MSI', installationId: 'msi' }
  ]

  it('names neither of them', () => {
    expect(pairedComputerOf(claimed, 'm5')).toBeUndefined()
    expect(pairedComputerOf(claimed, 'msi')?.id).toBe('msi-on-m5')
    expect(pairedComputerOf(claimed, null)).toBeUndefined()
  })

  it('sends no colour or name for it', () => {
    const reply = readMatchableSettings({
      settings: createGlobalSettingsFixture(),
      ui,
      environments: claimed
    })
    expect(Object.keys(reply.computers)).toEqual(['msi'])
  })
})

describe('a name or theme this computer cannot follow', () => {
  it('drops the name once the main computer has none for itself', () => {
    const { settings } = plan(mainReply(), {
      hostSettingOverrides: {
        'runtime:m5-here': { displayLabel: 'Old name', terminalRemotePredictiveEcho: 'off' }
      }
    })
    expect(settings.hostSettingOverrides).toEqual({
      'runtime:m5-here': { terminalRemotePredictiveEcho: 'off' }
    })
  })

  it('keeps its own terminal theme when the imported one is missing here', () => {
    const main = mainReply({ settings: { terminalThemeDark: 'custom:manual:solar' } })
    expect(plan(main, { terminalThemeDark: 'Dracula' }).settings).toEqual({})
    const terminalCustomThemes = [
      {
        id: 'solar',
        name: 'Solar',
        mode: 'dark' as const,
        source: 'manual' as const,
        importedAt: '2026-12-31',
        terminal: { background: '#000000', foreground: '#ffffff', red: '#ff0000' }
      }
    ]
    expect(
      plan(main, { terminalThemeDark: 'Dracula', terminalCustomThemes }).settings
    ).toMatchObject({ terminalThemeDark: 'custom:manual:solar' })
  })
})

describe('a setting changed on a computer that copies another', () => {
  it('is noticed only when the main computer decides it', () => {
    const before = createGlobalSettingsFixture({ diffWordWrap: true })
    const now = { ...before, diffWordWrap: false, workspaceDir: '/elsewhere' }

    expect(changedMatchedSettings(before, now)).toEqual(['diffWordWrap'])
  })
})
