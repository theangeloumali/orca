import { shallow } from '@/store/shallow'
import type { AppState } from '@/store/types'
import { getStructuredAgentSessionTabs } from '@/runtime/native-chat/tab-inventory/structured-agent-session-tabs'
import {
  workspaceOwnerKeys,
  type WorktreeRuntimeOwnerState
} from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import {
  selectDetectedWorktreesByRepo,
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import type { Tab } from '#shared/workspace-layout/tab-groups/tab-types'
import { getTerminalLeafPtyIds } from '@/lib/workspace/sidebar-visibility/visible-worktree-activity-inputs'

export const SEAM_PANE_OWNERSHIP_FIELDS = [
  ...workspaceOwnerKeys,
  'unifiedTabsByWorktree',
  'terminalLayoutsByTabId',
  'ptyIdsByTabId',
  'wslHostStatuses'
] as const satisfies readonly (keyof AppState)[]
type PaneOwnershipState = Pick<AppState, (typeof SEAM_PANE_OWNERSHIP_FIELDS)[number]>

const chatTabCopies = new WeakMap<object, Tab[]>()
/** The chat list keeps its identity across terminal title writes; a stable copy fits the pane-host read. */
function chatTabsOf(state: PaneOwnershipState): Tab[] {
  const chats = getStructuredAgentSessionTabs(state.unifiedTabsByWorktree)
  let copy = chatTabCopies.get(chats)
  if (!copy) {
    copy = [...chats]
    chatTabCopies.set(chats, copy)
  }
  return copy
}

// The store's own repo and folder types, so the workspace card's stopped-host rule reads them too.
function ownerFields(
  state: PaneOwnershipState
): Required<WorktreeRuntimeOwnerState> &
  Pick<AppState, 'repos' | 'folderWorkspaces' | 'projectGroups'> {
  return {
    repos: state.repos,
    settings: state.settings,
    worktreesByRepo: selectWorktreesByRepo(state),
    detectedWorktreesByRepo: selectDetectedWorktreesByRepo(state),
    folderWorkspaces: selectFolderWorkspaces(state),
    projectGroups: state.projectGroups,
    restoredRuntimeHostIdByWorkspaceSessionKey: state.restoredRuntimeHostIdByWorkspaceSessionKey,
    activeWorktreeId: state.activeWorktreeId,
    activeWorkspaceExecutionHostId: state.activeWorkspaceExecutionHostId,
    runtimeEnvironments: state.runtimeEnvironments,
    runtimeEnvironmentCatalogHydrated: state.runtimeEnvironmentCatalogHydrated,
    removedRuntimeEnvironmentIds: state.removedRuntimeEnvironmentIds,
    wslMovedProjects: state.wslMovedProjects
  }
}

/** Everything that decides which machine a pane or PTY runs on, and nothing a title write replaces. */
export function createPaneOwnershipProjection() {
  let previous: ReturnType<typeof project> | null = null
  function project(state: PaneOwnershipState) {
    // Shorthand keys: this is a read projection, which the layout-writer ratchet reads as such.
    const unifiedTabsByWorktree = chatTabsOf(state)
    const terminalLayoutsByTabId = getTerminalLeafPtyIds(state.terminalLayoutsByTabId)
    return {
      ...ownerFields(state),
      unifiedTabsByWorktree,
      terminalLayoutsByTabId,
      ptyIdsByTabId: state.ptyIdsByTabId,
      wslHostStatuses: state.wslHostStatuses
    }
  }
  return (state: PaneOwnershipState) => {
    const next = project(state)
    if (!previous || !shallow(previous, next)) {
      previous = next
    }
    return previous
  }
}
