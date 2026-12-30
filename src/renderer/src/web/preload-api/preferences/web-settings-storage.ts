import { getDefaultSettings } from '#shared/orca-profiles/constants'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import type { PersistedUIState } from '#shared/orca-profiles/persisted-ui-state-types'
import { osc52ClipboardDefaultOnOverridesPersistedOff } from '#shared/terminal/clipboard/osc52-clipboard-settings'
import { readStoredWebRuntimeEnvironment } from '../../pairing/web-runtime-environment'
import { republishWebKeybindingsForSettings } from '../keybindings/web-keybindings-api'
import {
  isStoredSettingsObject,
  mergeSettings,
  migrateStoredWebSettings,
  needsChatUiChoiceCarry,
  retainOriginalWebChatSetting
} from './web-preference-normalization'
import { webRuntimeState } from '../../runtime/client/web-runtime-session'
import { seedBrowserCohortDefaults } from './web-defaults-cohort'
import { SETTINGS_STORAGE_KEY, UI_STORAGE_KEY, readJson, writeJson } from '../web-storage'

export function getStoredSettings(): GlobalSettings {
  webRuntimeState.activeEnvironment ??= readStoredWebRuntimeEnvironment()
  const defaults = { ...getDefaultSettings('~'), artifactSharingEnabled: false } // Host grants it.
  const rawStoredSettings = window.localStorage.getItem(SETTINGS_STORAGE_KEY)
  const hasStoredSettings = isStoredSettingsObject(rawStoredSettings)
  const stored = readJson<Partial<GlobalSettings>>(SETTINGS_STORAGE_KEY, {})
  const migratedStored = migrateStoredWebSettings(stored)
  if (typeof migratedStored.terminalEqualizeSplitsNoticePending !== 'boolean') {
    migratedStored.terminalEqualizeSplitsNoticePending =
      hasStoredSettings && stored.terminalEqualizeSplits === undefined
  }
  seedBrowserCohortDefaults(migratedStored, rawStoredSettings)
  delete migratedStored.nativeChatAutoContinueAfterUsageLimit
  if (
    hasStoredSettings &&
    (stored.autoRenameBranchFromWork !== migratedStored.autoRenameBranchFromWork ||
      stored.autoRenameBranchFromWorkDefaultedOn !==
        migratedStored.autoRenameBranchFromWorkDefaultedOn ||
      stored.terminalCursorStyle !== migratedStored.terminalCursorStyle ||
      stored.terminalCursorStyleDefaultedToBlock !==
        migratedStored.terminalCursorStyleDefaultedToBlock ||
      // Keep this explicit migration check even though terminalCustomThemes identity currently forces the branch.
      stored.terminalAllowOsc52Clipboard !== migratedStored.terminalAllowOsc52Clipboard ||
      stored.terminalAllowOsc52ClipboardDefaultedOnForAllUsers !==
        migratedStored.terminalAllowOsc52ClipboardDefaultedOnForAllUsers ||
      stored.terminalCustomThemes !== migratedStored.terminalCustomThemes ||
      stored.terminalColorOverridesSplit !== migratedStored.terminalColorOverridesSplit ||
      stored.uiLanguage !== migratedStored.uiLanguage ||
      stored.pluginAppThemeLight !== migratedStored.pluginAppThemeLight ||
      stored.pluginAppThemeDark !== migratedStored.pluginAppThemeDark ||
      stored.experimentalAppRail !== migratedStored.experimentalAppRail ||
      stored.experimentalActivityCenter !== migratedStored.experimentalActivityCenter ||
      stored.showMobileButton !== migratedStored.showMobileButton ||
      stored.experimentalWorktreeCardV2 !== migratedStored.experimentalWorktreeCardV2 ||
      stored.worktreeCardStyleInSettings !== migratedStored.worktreeCardStyleInSettings ||
      stored.terminalEqualizeSplitsNoticePending !==
        migratedStored.terminalEqualizeSplitsNoticePending ||
      stored.nativeChatComposerDetails !== migratedStored.nativeChatComposerDetails ||
      stored.nativeChatMarkNewMessages !== migratedStored.nativeChatMarkNewMessages ||
      needsChatUiChoiceCarry(stored) ||
      stored.uiLanguagePortugueseMigrationApplied !== true)
  ) {
    try {
      writeJson(SETTINGS_STORAGE_KEY, retainOriginalWebChatSetting(migratedStored, stored))
      if (osc52ClipboardDefaultOnOverridesPersistedOff(stored)) {
        // readLocalWebUIState calls getStoredSettings; raw merge avoids recursive migration writes.
        writeJson(UI_STORAGE_KEY, {
          ...readJson<Partial<PersistedUIState>>(UI_STORAGE_KEY, {}),
          osc52ClipboardDefaultOnNoticePending: true
        })
      }
    } catch {
      // Why: startup reads settings while building window.api, so a full or denied
      // localStorage must not stop the web client. The next settings read retries it.
    }
  }
  const settings = mergeSettings(
    {
      ...defaults,
      activeRuntimeEnvironmentId: null
    },
    migratedStored
  )
  delete settings.nativeChatAutoContinueAfterUsageLimit
  delete settings.zcodePlanSite
  settings.floatingTerminalEnabled = false // A browser tab cannot host it, whatever was stored (#40268).
  return settings
}

export function writeStoredSettings(
  settings: GlobalSettings,
  explicitActiveRuntimeEnvironmentId?: string | null
): void {
  const stored = readJson<Partial<GlobalSettings>>(SETTINGS_STORAGE_KEY, {})
  const durable = retainOriginalWebChatSetting(settings, stored)
  delete durable.nativeChatAutoContinueAfterUsageLimit
  delete durable.skillsPageAvailable
  if (explicitActiveRuntimeEnvironmentId !== undefined) {
    durable.activeRuntimeEnvironmentId = explicitActiveRuntimeEnvironmentId
  } else if (Object.hasOwn(stored, 'activeRuntimeEnvironmentId')) {
    durable.activeRuntimeEnvironmentId = stored.activeRuntimeEnvironmentId ?? null
  } else {
    delete durable.activeRuntimeEnvironmentId
  }
  writeJson(SETTINGS_STORAGE_KEY, durable)
  republishWebKeybindingsForSettings(durable)
}
