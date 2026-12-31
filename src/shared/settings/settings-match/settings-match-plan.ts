import type { ExecutionHostId } from '../../execution-host/execution-host'
import type { HostSettingOverrides } from '../../execution-host/host-setting-overrides'
import { sameJson } from '../../workspace-layout/persistence/workspace-layout-load-report'
import type { GlobalSettings } from '../global-settings-types'
import {
  ComputerAppearanceSchema,
  type ComputerAppearance,
  type MatchableSettings
} from './matchable-settings'
import { acceptsMatchedValue, matchedNotifications, matchedSettingKeys } from './matched-settings'
import { MATCHED_SIDEBAR_FIELDS, readMatchedSidebar, type MatchedSidebar } from './matched-sidebar'

export function changedMatchedSettings(
  before: GlobalSettings,
  now: GlobalSettings
): (keyof GlobalSettings)[] {
  const keys: (keyof GlobalSettings)[] = [...matchedSettingKeys(), 'hostSettingOverrides']
  return keys.filter((key) => !sameJson(before[key], now[key]))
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
    const { color: _color, sectionTint: _sectionTint, ...kept } = next[hostId] ?? {}
    const merged = { ...kept, ...appearance.data }
    if (Object.keys(merged).length > 0) {
      next[hostId] = merged
    } else {
      delete next[hostId]
    }
  }
  return next
}

function matchedValues(
  main: MatchableSettings,
  own: GlobalSettings,
  defaults: GlobalSettings,
  platform: NodeJS.Platform
): Record<string, unknown> {
  const changes: Record<string, unknown> = {}
  const unset = new Set(main.unset)
  for (const key of matchedSettingKeys()) {
    const sent = unset.has(key) ? defaults[key] : main.settings[key]
    if (!unset.has(key) && !acceptsMatchedValue(key, sent, platform)) {
      continue
    }
    const value =
      key === 'notifications' ? { ...own.notifications, ...matchedNotifications(sent) } : sent
    if (!sameJson(value, own[key])) {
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
  defaults: GlobalSettings
  platform: NodeJS.Platform
  hostIdByInstallation: ReadonlyMap<string, ExecutionHostId>
}): SettingsMatchPlan {
  const { main, mainId, own, ownSidebar, defaults, platform, hostIdByInstallation } = args
  const settings = matchedValues(main, own, defaults, platform)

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
