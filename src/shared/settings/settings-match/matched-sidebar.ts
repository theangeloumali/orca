import type { PersistedUIState } from '../../orca-profiles/persisted-ui-state-types'
import { UiUpdateFields } from '../../rpc-contract/client-ui/client-ui-params'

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

export type MatchedSidebarField = (typeof MATCHED_SIDEBAR_FIELDS)[number]
export type MatchedSidebar = Partial<Pick<PersistedUIState, MatchedSidebarField>>

export function readMatchedSidebar(ui: object): MatchedSidebar {
  return Object.fromEntries(
    MATCHED_SIDEBAR_FIELDS.flatMap((field) => {
      const choice = UiUpdateFields.shape[field].safeParse(Reflect.get(ui, field))
      return choice.success && choice.data !== undefined ? [[field, choice.data]] : []
    })
  )
}
