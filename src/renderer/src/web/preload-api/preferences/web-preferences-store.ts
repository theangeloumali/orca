import * as chatSettings from './web-native-chat-settings'
import type { PreloadApi } from '../../../../../preload/api-types'
import { getStoredSettings, writeStoredSettings } from './web-settings-storage'
import { normalizeWorktreeVisibilityDefaults } from '../../../../../shared/worktree/visibility/external-worktree-visibility'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  applyPRBotAuthorOverride,
  normalizePRBotAuthorOverrides
} from '../../../../../shared/source-control/review-comments/pr-bot-author-overrides'
import * as prefNorm from './web-preference-normalization'
import { callRuntimeResult } from '../../runtime/client/web-runtime-calls'
import { followHostVoiceSettings } from '../agents/web-speech-api'
import {
  requireActiveEnvironmentOrNull,
  webRuntimeState
} from '../../runtime/client/web-runtime-session'
import { zcodePlanSiteOwner, settingsForZcodePlanSiteOwner } from './web-zcode-plan-site'
import * as cardPreferences from '../workspaces/web-worktree-card-style-sync'

let skillsPageOwner: string | null = null

export { getStoredSettings, writeStoredSettings } from './web-settings-storage'
export type WebSettingsApi = NonNullable<PreloadApi['settings']>
type SettingsResult = { settings: Partial<GlobalSettings> }

function settleRuntimeSettings(patch: Partial<GlobalSettings>): GlobalSettings {
  const next = prefNorm.mergeRuntimeSettings(getStoredSettings(), patch)
  writeStoredSettings(next)
  return next
}

export async function getRuntimeBackedStoredSettings(): Promise<GlobalSettings> {
  const local = getStoredSettings()
  const requestedEnvironment = requireActiveEnvironmentOrNull()
  const requestedSiteOwner = zcodePlanSiteOwner(requestedEnvironment)
  if (!requestedEnvironment) {
    return settingsForActiveVisibilityOwner(local)
  }
  try {
    // A reply after the host changed still merges; publish keeps consent to the pairing that answered.
    const result = await callRuntimeResult<SettingsResult>('settings.get', undefined, 15_000)
    const runtimeSettings = followHostVoiceSettings(local, result.settings)
    const currentEnvironment = requireActiveEnvironmentOrNull()
    if (currentEnvironment?.id === requestedEnvironment.id) {
      const visibilityDefaults = normalizeWorktreeVisibilityDefaults(
        result.settings.worktreeVisibilityDefaults
      )
      webRuntimeState.worktreeVisibilityDefaultsRuntimeEnvironmentId = visibilityDefaults
        ? requestedEnvironment.id
        : null
      webRuntimeState.worktreeVisibilityDefaultsRuntimeValue = visibilityDefaults ?? null
    }
    Object.assign(
      runtimeSettings,
      cardPreferences.read(
        result.settings,
        requestedEnvironment.id,
        currentEnvironment?.id === requestedEnvironment.id
      )
    )
    if (typeof result.settings.minimaxGroupId === 'string') {
      runtimeSettings.minimaxGroupId = result.settings.minimaxGroupId
    }
    if (typeof result.settings.minimaxUsageModels === 'string') {
      runtimeSettings.minimaxUsageModels = result.settings.minimaxUsageModels
    }
    if (zcodePlanSiteOwner(currentEnvironment) === requestedSiteOwner) {
      // Older hosts predate the rollout and retain access.
      skillsPageOwner = result.settings.skillsPageAvailable !== false ? requestedSiteOwner : null
      webRuntimeState.zcodePlanSiteRuntimeOwner = requestedSiteOwner
      const site = result.settings.zcodePlanSite
      webRuntimeState.zcodePlanSiteRuntimeValue =
        site === 'zai' || site === 'bigmodel' ? site : null
    }
    if (
      result.settings.minimaxEndpoint === 'overseas' ||
      result.settings.minimaxEndpoint === 'cn'
    ) {
      runtimeSettings.minimaxEndpoint = result.settings.minimaxEndpoint
    }
    if (Array.isArray(result.settings.prBotAuthorOverrides)) {
      runtimeSettings.prBotAuthorOverrides = normalizePRBotAuthorOverrides(
        result.settings.prBotAuthorOverrides
      )
    }
    Object.assign(
      runtimeSettings,
      prefNorm.runtimeChatPermissionSetting(result.settings),
      prefNorm.isSameRuntimeEnvironment(currentEnvironment, requestedEnvironment)
        ? prefNorm.runtimeWorkspaceDirectorySettings(result.settings)
        : {}
    )
    chatSettings.publish(requestedEnvironment, result.settings)
    // Read-only host capability; a host without a sharing service omits it, which must not keep a stale local grant.
    runtimeSettings.artifactSharingEnabled = result.settings.artifactSharingEnabled === true
    runtimeSettings.agentSkillSharingEnabled = result.settings.agentSkillSharingEnabled === true
    return settingsForActiveVisibilityOwner(settleRuntimeSettings(runtimeSettings))
  } catch {
    // Why: unpaired/offline web clients keep a local settings fallback.
    return settingsForActiveVisibilityOwner(getStoredSettings())
  }
}

export function settingsForActiveVisibilityOwner(settings: GlobalSettings): GlobalSettings {
  const environment = requireActiveEnvironmentOrNull()
  const ownedSettings = chatSettings.project(settingsForZcodePlanSiteOwner(settings, environment))
  ownedSettings.skillsPageAvailable =
    skillsPageOwner !== null && zcodePlanSiteOwner(environment) === skillsPageOwner
  if (!environment) {
    return ownedSettings
  }
  if (
    environment.id === webRuntimeState.worktreeVisibilityDefaultsRuntimeEnvironmentId &&
    webRuntimeState.worktreeVisibilityDefaultsRuntimeValue
  ) {
    return {
      ...ownedSettings,
      worktreeVisibilityDefaults: webRuntimeState.worktreeVisibilityDefaultsRuntimeValue
    }
  }
  const { worktreeVisibilityDefaults: _unsupported, ...supportedSettings } = ownedSettings
  return supportedSettings as GlobalSettings
}

export async function syncRuntimeBackedSettings(
  updates: Partial<GlobalSettings>
): Promise<GlobalSettings> {
  const requestedEnvironment = requireActiveEnvironmentOrNull()
  if (requestedEnvironment) {
    const runtimeUpdates: Partial<GlobalSettings> = {}
    const visibilityDefaults = normalizeWorktreeVisibilityDefaults(
      updates.worktreeVisibilityDefaults
    )
    if (visibilityDefaults) {
      runtimeUpdates.worktreeVisibilityDefaults = visibilityDefaults
    }
    Object.assign(runtimeUpdates, cardPreferences.updates(updates, requestedEnvironment.id))
    if (typeof updates.minimaxGroupId === 'string') {
      runtimeUpdates.minimaxGroupId = updates.minimaxGroupId
    }
    if (typeof updates.minimaxUsageModels === 'string') {
      runtimeUpdates.minimaxUsageModels = updates.minimaxUsageModels
    }
    if (updates.minimaxEndpoint === 'overseas' || updates.minimaxEndpoint === 'cn') {
      runtimeUpdates.minimaxEndpoint = updates.minimaxEndpoint
    }
    if (Array.isArray(updates.prBotAuthorOverrides)) {
      runtimeUpdates.prBotAuthorOverrides = normalizePRBotAuthorOverrides(
        updates.prBotAuthorOverrides
      )
    }
    const workspaceDirUpdates = prefNorm.runtimeWorkspaceDirectorySettingUpdates(updates)
    const hasWorkspaceDirUpdates = Object.keys(workspaceDirUpdates).length > 0
    Object.assign(
      runtimeUpdates,
      workspaceDirUpdates,
      await chatSettings.updates(updates, requestedEnvironment)
    )
    if (Object.keys(runtimeUpdates).length > 0) {
      try {
        // Host-gated settings are written only to the host whose support was checked.
        const result =
          hasWorkspaceDirUpdates ||
          typeof runtimeUpdates.nativeChatAutoContinueAfterUsageLimit === 'boolean' ||
          typeof runtimeUpdates.worktreeCardDetailsRow === 'boolean' ||
          typeof runtimeUpdates.experimentalWorktreeCardV2 === 'boolean'
            ? await chatSettings.call<SettingsResult>(
                requestedEnvironment,
                'settings.update',
                runtimeUpdates
              )
            : await callRuntimeResult<SettingsResult>('settings.update', runtimeUpdates, 15_000)
        chatSettings.publish(requestedEnvironment, result.settings)
        const runtimeSettings = prefNorm.stripBrowserLocalRuntimeSettings(result.settings)
        delete runtimeSettings.activeRuntimeEnvironmentId
        const sameEnvironment = prefNorm.isSameRuntimeEnvironment(
          requireActiveEnvironmentOrNull(),
          requestedEnvironment
        )
        const updatedVisibilityDefaults = normalizeWorktreeVisibilityDefaults(
          runtimeSettings.worktreeVisibilityDefaults
        )
        if (sameEnvironment && updatedVisibilityDefaults) {
          webRuntimeState.worktreeVisibilityDefaultsRuntimeEnvironmentId = requestedEnvironment.id
          webRuntimeState.worktreeVisibilityDefaultsRuntimeValue = updatedVisibilityDefaults
        }
        delete runtimeSettings.worktreeVisibilityDefaults
        if (!sameEnvironment) {
          prefNorm.stripStaleEnvironmentRuntimeSettings(runtimeSettings)
        }
        return settleRuntimeSettings(runtimeSettings)
      } catch (error) {
        if (
          visibilityDefaults ||
          hasWorkspaceDirUpdates ||
          typeof runtimeUpdates.nativeChatAutoContinueAfterUsageLimit === 'boolean'
        ) {
          throw error
        }
        // Why: unpaired/offline web clients still need local settings persistence.
        return getStoredSettings()
      }
    }
  }
  return getStoredSettings()
}

export async function updateRuntimePRBotAuthorOverride(args: {
  author: string
  isBot: boolean
}): Promise<GlobalSettings> {
  if (requireActiveEnvironmentOrNull()) {
    // Why: don't report a successful mark the authoritative runtime failed to persist and will later overwrite.
    const result = await callRuntimeResult<{ settings: Partial<GlobalSettings> }>(
      'settings.updatePRBotAuthorOverride',
      args,
      15_000
    )
    return settleRuntimeSettings({
      prBotAuthorOverrides: normalizePRBotAuthorOverrides(result.settings.prBotAuthorOverrides)
    })
  }
  const local = getStoredSettings()
  const next = prefNorm.mergeSettings(local, {
    prBotAuthorOverrides: applyPRBotAuthorOverride(
      local.prBotAuthorOverrides,
      args.author,
      args.isBot
    )
  })
  writeStoredSettings(next)
  return next
}
