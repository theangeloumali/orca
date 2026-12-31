import * as z from 'zod'
import { isTuiAgent, TUI_AGENT_CONFIG } from '../../agent-launch/catalog/tui-agent-config'
import { APP_ICON_OPTIONS } from '../../app-lifecycle/identity/app-icon'
import { COMPUTER_AWAKE_MODES } from '../../app-lifecycle/computer-awake-mode'
import type { NotificationSettings } from '../../notifications/notification-settings-types'
import type {
  AppThemeSlotSelection,
  CodeEditorThemeChoice
} from '../../plugins/appearance/plugin-appearance-settings-types'
import { WorkspaceCleanupRulesParam } from '../../rpc-contract/workspace-cleanup/workspace-cleanup-policy-params'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { isTaskProvider, type TaskProvider } from '../../work-items/task-providers'
import { TASK_VIEW_PRESET_IDS } from '../../work-items/task-preset-query'
import type { GlobalSettings } from '../global-settings-types'
import { PAIRED_DESKTOP_ONLY_HOST_SETTING_KEYS } from '../host-owned-settings'
import {
  isValidPortableSetting,
  PORTABLE_SETTING_KEYS,
  type PortableSettingKey
} from '../settings-file/portable-settings'

const PLUGIN_ID_MAX_LENGTH = 300
const MAX_IDLE_MINUTES = 7 * 24 * 60
const MAX_IDLE_MS = MAX_IDLE_MINUTES * 60 * 1000

function isPluginId(value: unknown): value is `plugin:${string}` {
  return (
    typeof value === 'string' && value.startsWith('plugin:') && value.length <= PLUGIN_ID_MAX_LENGTH
  )
}

const AppThemeSlot = lazyZodSchema(() =>
  z.custom<AppThemeSlotSelection | null>(
    (value) => value === null || value === 'match-terminal' || isPluginId(value)
  )
)
const EditorThemeSlot = lazyZodSchema(() =>
  z.custom<CodeEditorThemeChoice | null>(
    (value) => value === null || value === 'light' || value === 'dark' || isPluginId(value)
  )
)
const TaskProviderChoice = lazyZodSchema(() => z.custom<TaskProvider>(isTaskProvider))

const MatchedNotifications = lazyZodSchema(() =>
  z.object({
    enabled: z.boolean(),
    agentTaskComplete: z.boolean(),
    agentNeedsInput: z.boolean(),
    terminalBell: z.boolean(),
    suppressWhenFocused: z.boolean(),
    notifyHiddenWorkspaces: z.boolean(),
    dockUnreadBadge: z.boolean(),
    customSoundVolume: z.number().min(0).max(100),
    customSoundId: z.enum([
      'system',
      'none',
      'two-tone',
      'bong',
      'thump',
      'blip',
      'sonar',
      'blop',
      'ding',
      'clack',
      'beep'
    ])
  } satisfies { [K in keyof NotificationSettings]?: z.ZodType<NotificationSettings[K]> })
)

const AddedSettings = lazyZodSchema(() =>
  z.object({
    leftSidebarAppearanceMode: z.enum(['default', 'match-terminal', 'tinted']),
    leftSidebarTintColor: z.string().regex(/^#[0-9a-f]{6}$/i),
    leftSidebarTintOpacity: z.number().min(0).max(1),
    pluginAppThemeLight: AppThemeSlot,
    pluginAppThemeDark: AppThemeSlot,
    editorThemeLight: EditorThemeSlot,
    editorThemeDark: EditorThemeSlot,
    pluginIconTheme: z.custom<`plugin:${string}`>(isPluginId).nullable(),
    appIcon: z.enum(APP_ICON_OPTIONS.map((option) => option.id)),
    claudeCodeThemeSync: z.boolean(),
    showMobileButton: z.boolean(),
    showPluginsButton: z.boolean(),
    showProjectsSection: z.boolean(),
    showBotsSection: z.boolean(),
    showThreadsSection: z.boolean(),
    rightSidebarOpenByDefault: z.boolean(),
    worktreeCardDetailsRow: z.boolean(),
    experimentalActivityCenter: z.boolean(),
    experimentalAgentDashboardMode: z.enum(['in-window', 'popout']),
    experimentalAgentDashboardPopout: z.boolean(),
    experimentalAgentDashboardShowIdle: z.boolean(),
    experimentalAppRail: z.boolean(),
    experimentalNewAgentLoader: z.boolean(),
    experimentalNewWorktreeCardStyle: z.boolean(),
    experimentalUnifiedSidebar: z.boolean(),
    experimentalWorktreeCardV2: z.boolean(),
    unifiedSidebarView: z
      .object({
        workspaces: z.boolean(),
        showProjectsSection: z.boolean(),
        threadGroupBy: z.enum(['none', 'repo', 'pr-status', 'agent-status']),
        plainTerminals: z.boolean(),
        closedThreads: z.boolean(),
        reviews: z.boolean(),
        newChatsStartIn: z.enum(['last', 'new']),
        workspaceName: z.boolean(),
        projectName: z.boolean(),
        agentIcon: z.boolean(),
        timestamp: z.boolean(),
        status: z.boolean()
      })
      .partial()
      .strict(),
    floatingTerminalEnabled: z.boolean(),
    floatingTerminalTriggerLocation: z.enum(['floating-button', 'status-bar']),
    experimentalAgentHibernation: z.boolean(),
    agentHibernationIdleMs: z.number().min(0).max(MAX_IDLE_MS),
    keepComputerAwakeWhileAgentsRun: z.boolean(),
    computerAwakeMode: z.enum(COMPUTER_AWAKE_MODES),
    keepScreenOn: z.boolean(),
    nativeChatComposerDetails: z.boolean(),
    nativeChatContinueInTerminalButton: z.boolean(),
    nativeChatMarkNewMessages: z.boolean(),
    nativeChatQueueFollowUps: z.boolean(),
    nativeChatResumeWorkOnRestart: z.boolean(),
    nativeChatIdleStopMinutes: z.number().min(0).max(MAX_IDLE_MINUTES),
    nativeChatIdleCompaction: z.boolean(),
    openLinksInAppPlacement: z.enum(['split', 'tab']),
    visibleTaskProviders: z.array(TaskProviderChoice).max(50),
    defaultTaskSource: TaskProviderChoice,
    defaultTaskViewPreset: z.enum(TASK_VIEW_PRESET_IDS),
    aiVaultSearch: z.object({
      enabled: z.boolean(),
      historyDays: z.number().int().min(1).max(36_500).nullable()
    }),
    skipCodexRateLimitResetConfirm: z.boolean(),
    workspaceCleanupPolicy: WorkspaceCleanupRulesParam.required({ botWorkspaces: true }),
    deleteOrcaChatsWithWorkspace: z.literal(false)
  } satisfies { [K in keyof GlobalSettings]?: z.ZodType<Exclude<GlobalSettings[K], undefined>> })
)

const SET_ON_EACH_COMPUTER: ReadonlySet<string> = new Set<PortableSettingKey>([
  'appFontFamily',
  'editorFontFamily',
  'terminalFontFamily',
  'terminalFontWeight'
])
const SET_ONLY_BY_A_PERSON: ReadonlySet<string> = new Set(PAIRED_DESKTOP_ONLY_HOST_SETTING_KEYS)

type AddedSettingKey = keyof typeof AddedSettings.shape
export type MatchedSettingKey = PortableSettingKey | AddedSettingKey | 'notifications'

function isAddedSettingKey(key: string): key is AddedSettingKey {
  return Object.hasOwn(AddedSettings.shape, key)
}

function isMatchedPortableKey(key: PortableSettingKey): boolean {
  return !SET_ON_EACH_COMPUTER.has(key) && !SET_ONLY_BY_A_PERSON.has(key)
}

export function matchedSettingKeys(): MatchedSettingKey[] {
  return [
    ...PORTABLE_SETTING_KEYS.filter(isMatchedPortableKey),
    ...Object.keys(AddedSettings.shape).filter(isAddedSettingKey),
    'notifications'
  ]
}

function runsOn(agent: unknown, platform: NodeJS.Platform): boolean {
  if (typeof agent !== 'string' || !isTuiAgent(agent)) {
    return true
  }
  const unsupported: readonly string[] = TUI_AGENT_CONFIG[agent].detectUnsupportedRuntimes ?? []
  return !unsupported.includes(platform)
}

export function acceptsMatchedValue(
  key: MatchedSettingKey,
  value: unknown,
  platform: NodeJS.Platform
): boolean {
  if (key === 'notifications') {
    return Object.keys(matchedNotifications(value)).length > 0
  }
  if (isAddedSettingKey(key)) {
    return AddedSettings.shape[key].safeParse(value).success
  }
  return (
    isValidPortableSetting(key, value) && (key !== 'defaultTuiAgent' || runsOn(value, platform))
  )
}

export function matchedNotifications(value: unknown): Partial<NotificationSettings> {
  if (typeof value !== 'object' || value === null) {
    return {}
  }
  return Object.fromEntries(
    Object.entries(MatchedNotifications.shape).flatMap(([key, schema]) => {
      const choice = schema.safeParse(Reflect.get(value, key))
      return choice.success ? [[key, choice.data]] : []
    })
  )
}
