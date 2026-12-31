import type { ExecutionHostId } from '../execution-host/execution-host'
import type { HostSettingOverrides } from '../execution-host/host-setting-overrides'
import { getDefaultSettings } from '../orca-profiles/constants'
import { parseCustomTerminalThemeSelection } from '../terminal-themes/terminal-custom-themes'
import { lookupTerminalTheme } from '../terminal-themes/terminal-theme-selection'
import { sameJson } from '../workspace-layout/persistence/workspace-layout-load-report'
import type { GlobalSettings } from '../settings/global-settings-types'
import type {
  ComputerAppearance,
  MatchableSettings
} from '../rpc-contract/client-ui/client-settings-rpc-results'
import { ComputerAppearanceSchema } from './matchable-settings'
import {
  acceptsMatchedValue,
  matchedNotifications,
  matchedSettingKeys,
  settingInUse
} from './matched-settings'
import { MATCHED_SIDEBAR_FIELDS, readMatchedSidebar, type MatchedSidebar } from './matched-sidebar'

export function changedMatchedSettings(
  before: GlobalSettings,
  now: GlobalSettings
): (keyof GlobalSettings)[] {
  const keys: (keyof GlobalSettings)[] = [...matchedSettingKeys(), 'hostSettingOverrides']
  return keys.filter((key) => !sameJson(settingInUse(before, key), settingInUse(now, key)))
}

export type SettingsMatchPlan = {
  settings: Partial<GlobalSettings>
  sidebar: MatchedSidebar
}

type HostOverrides = Partial<Record<ExecutionHostId, HostSettingOverrides>>

function matchedOverrides(
  own: HostOverrides | undefined,
  appearances: ReadonlyMap<string, ComputerAppearance>,
  hostIdByInstallation: ReadonlyMap<string, ExecutionHostId>
): HostOverrides {
  const next: HostOverrides = { ...own }
  for (const [installationId, hostId] of hostIdByInstallation) {
    const appearance = ComputerAppearanceSchema.safeParse(appearances.get(installationId))
    if (!appearance.success) {
      continue
    }
    const {
      displayLabel: _displayLabel,
      color: _color,
      sectionTint: _sectionTint,
      ...kept
    } = next[hostId] ?? {}
    const merged = { ...kept, ...appearance.data }
    if (Object.keys(merged).length > 0) {
      next[hostId] = merged
    } else {
      delete next[hostId]
    }
  }
  return next
}

function namesMissingTheme(own: GlobalSettings, sent: unknown): boolean {
  return (
    typeof sent === 'string' &&
    parseCustomTerminalThemeSelection(sent) !== null &&
    lookupTerminalTheme(own, sent) === null
  )
}

function matchedValues(
  main: MatchableSettings,
  own: GlobalSettings,
  platform: NodeJS.Platform
): Record<string, unknown> {
  const changes: Record<string, unknown> = {}
  const unset = new Set(main.unset)
  const defaults = getDefaultSettings('')
  for (const key of matchedSettingKeys()) {
    const sent = unset.has(key) ? defaults[key] : main.settings[key]
    if (!unset.has(key) && !acceptsMatchedValue(key, sent, platform)) {
      continue
    }
    if (namesMissingTheme(own, sent)) {
      continue
    }
    const value =
      key === 'notifications' ? { ...own.notifications, ...matchedNotifications(sent) } : sent
    if (!sameJson(value, settingInUse(own, key))) {
      changes[key] = value
    }
  }
  return changes
}

export function planSettingsMatch(args: {
  main: MatchableSettings
  mainId: string
  own: GlobalSettings
  ownSidebar: MatchedSidebar
  platform: NodeJS.Platform
  hostIdByInstallation: ReadonlyMap<string, ExecutionHostId>
}): SettingsMatchPlan {
  const { main, mainId, own, ownSidebar, platform, hostIdByInstallation } = args
  const settings = matchedValues(main, own, platform)

  const hostSettingOverrides = matchedOverrides(
    own.hostSettingOverrides,
    new Map([...Object.entries(main.computers), [mainId, main.self]]),
    hostIdByInstallation
  )
  if (!sameJson(hostSettingOverrides, own.hostSettingOverrides ?? {})) {
    settings.hostSettingOverrides = hostSettingOverrides
  }

  const sidebar = readMatchedSidebar(main.sidebar)
  const seen = own.settingsMatchSeen?.source === mainId ? own.settingsMatchSeen.sidebar : {}
  const changedSidebar = Object.fromEntries(
    MATCHED_SIDEBAR_FIELDS.flatMap((field) =>
      field in sidebar &&
      !sameJson(sidebar[field], seen[field]) &&
      !sameJson(sidebar[field], ownSidebar[field])
        ? [[field, sidebar[field]]]
        : []
    )
  )
  const nowSeen = { source: mainId, sidebar }
  if (Object.keys(sidebar).length > 0 && !sameJson(nowSeen, own.settingsMatchSeen)) {
    settings.settingsMatchSeen = nowSeen
  }
  return { settings, sidebar: changedSidebar }
}
