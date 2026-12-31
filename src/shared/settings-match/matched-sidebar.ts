import type { PersistedUIState } from '../orca-profiles/persisted-ui-state-types'
import type { GlobalSettings } from '../settings/global-settings-types'
import { UiUpdateFields } from '../rpc-contract/client-ui/client-ui-params'

export const MATCHED_SIDEBAR_FIELDS = [
  'groupBy',
  'sortBy',
  'projectOrderBy',
  'showWorkspaceHostSections',
  'hideSleepingWorkspaces',
  'showOnlyRunningTerminals',
  'alwaysShowDefaultBranchWorkspace',
  'hideDefaultBranchWorkspace',
  'hideAutomationGeneratedWorkspaces',
  'hideCliCreatedWorkspaces',
  'hideDetachedHeadWorkspaces',
  'worktreeCardProperties',
  'agentActivityDisplayMode',
  'showAgentModels'
] as const satisfies readonly (keyof PersistedUIState)[]

type MatchedSidebarField = (typeof MATCHED_SIDEBAR_FIELDS)[number]
export type MatchedSidebar = Partial<Pick<PersistedUIState, MatchedSidebarField>>

export function readMatchedSidebar(ui: object): MatchedSidebar {
  return Object.fromEntries(
    MATCHED_SIDEBAR_FIELDS.flatMap((field) => {
      const choice = UiUpdateFields.shape[field].safeParse(Reflect.get(ui, field))
      return choice.success && choice.data !== undefined ? [[field, choice.data]] : []
    })
  )
}

export function forgetSeenSidebar(
  current: Pick<GlobalSettings, 'settingsMatchSource'>,
  updates: Partial<GlobalSettings>
): Pick<GlobalSettings, 'settingsMatchSeen'> {
  return 'settingsMatchSource' in updates &&
    updates.settingsMatchSource !== current.settingsMatchSource
    ? { settingsMatchSeen: undefined }
    : {}
}
