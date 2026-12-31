import * as z from 'zod'
import { HOST_SECTION_TINTS, pickHostAppearance } from '../../execution-host/host-appearance'
import {
  getHostDisplayLabelOverrides,
  type HostSettingOverrides
} from '../../execution-host/host-setting-overrides'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../execution-host/execution-host'
import type { PersistedUIState } from '../../orca-profiles/persisted-ui-state-types'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import type { GlobalSettings } from '../global-settings-types'
import { matchedNotifications, matchedSettingKeys } from './matched-settings'
import { readMatchedSidebar } from './matched-sidebar'

export const ComputerAppearanceSchema = lazyZodSchema(() =>
  z.object({
    displayLabel: z.string().min(1).max(200).optional(),
    color: z.string().min(1).max(32).optional(),
    sectionTint: z.enum(HOST_SECTION_TINTS).optional()
  })
)
export type ComputerAppearance = z.output<typeof ComputerAppearanceSchema>

export type MatchableSettings = {
  settings: Readonly<Record<string, unknown>>
  unset: readonly string[]
  sidebar: Readonly<Record<string, unknown>>
  self: ComputerAppearance
  computers: Readonly<Record<string, ComputerAppearance>>
  copiesAnother: boolean
}

type PairedComputer = { id: string; name: string; installationId?: string }

export function readMatchableSettings(args: {
  settings: Partial<GlobalSettings>
  ui: PersistedUIState
  environments: readonly PairedComputer[]
}): MatchableSettings {
  const { settings, ui, environments } = args
  const values: Record<string, unknown> = {}
  const unset: string[] = []
  for (const key of matchedSettingKeys()) {
    const value = key === 'notifications' ? matchedNotifications(settings[key]) : settings[key]
    if (value === undefined) {
      unset.push(key)
    } else {
      values[key] = value
    }
  }
  const labels = getHostDisplayLabelOverrides(settings)
  const appearanceOf = (hostId: ExecutionHostId, name?: string): ComputerAppearance => {
    const stored: HostSettingOverrides = settings.hostSettingOverrides?.[hostId] ?? {}
    const displayLabel = labels.get(hostId) ?? name
    return { ...(displayLabel ? { displayLabel } : {}), ...pickHostAppearance(stored) }
  }
  return {
    settings: values,
    unset,
    sidebar: readMatchedSidebar(ui),
    self: appearanceOf(LOCAL_EXECUTION_HOST_ID),
    computers: Object.fromEntries(
      environments.flatMap(({ id, name, installationId }) =>
        installationId ? [[installationId, appearanceOf(toRuntimeExecutionHostId(id), name)]] : []
      )
    ),
    copiesAnother: Boolean(settings.settingsMatchSource)
  }
}
