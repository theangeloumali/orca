import { selectSidebarLineageParentIdentities } from '@/store/slices/worktrees/metadata/cross-store-lineage-parents'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { getSettingsFocusedExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { getWorktreeIdsWithLiveAgent } from '@/lib/workspace/activity/worktree-activity-state'
import type { AppState } from '@/store/types'
import type { RuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { SIDEBAR_FILTER_KEYS } from './sidebar-filter-actions'
import {
  getOpenChatHostsByWorktreeId,
  getWorktreeIdsWithStructuredChat
} from './visible-worktree-activity-inputs'
import {
  EMPTY_PAIRED_DEVICE_IDS_BY_ENVIRONMENT,
  getPairedDeviceIdsByEnvironment
} from '../../../../../shared/workspace-view/workspace-creator-visibility'
import type { VisibleWorktreeOptions } from './compute-visible-worktrees'
import { createWorktreeNeedsYouReader } from './desktop-workspace-row-facts'
import { selectUnusedBareStores } from './unused-bare-stores'
import { MAIN_WINDOW_KEY } from '../../../../../shared/window-ownership/window-claims'
import {
  canHidePoppedOut,
  currentWindowKey
} from '@/lib/workspace/ownership/window-ownership-client'
import { getWindowOwnershipIndex } from '@/lib/workspace/ownership/window-ownership-index'
import { indexHiddenProjects } from '../../../../../shared/project/catalog/hidden-projects'
import { getSidebarProjectGroupingFromState } from './sidebar-project-grouping'

export const SEAM_VISIBLE_WORKTREE_OPTIONS_FIELDS = [
  ...SIDEBAR_FILTER_KEYS,
  'agentStatusByPaneKey',
  'agentStatusEpoch',
  'browserTabsByWorktree',
  'crossStoreLineageByStoreKey',
  'folderWorkspaces',
  'ownLineageInstallationId',
  'pendingSidebarParents',
  'projectHostSetups',
  'projects',
  'ptyIdsByTabId',
  'removedRuntimeEnvironmentIds',
  'repos',
  'runtimeEnvironments',
  'settings',
  'showWorkspaceHostSections',
  'sortBy',
  'structuredChatSleptAtByPaneKey',
  'tabsByWorktree',
  'unifiedTabsByWorktree',
  'workspaceLineageByChildKey',
  'worktreeLineageById',
  'worktreesByRepo',
  'wslHostStatuses'
] as const satisfies readonly (keyof AppState)[]

/** Isolate store reads so sidebar, palette and keyboard shortcuts can share the pure visibility filter. */
export function buildVisibleWorktreeOptionsFromState(
  state: Pick<AppState, (typeof SEAM_VISIBLE_WORKTREE_OPTIONS_FIELDS)[number]>,
  statuses: RuntimeStatuses,
  repoMap: Map<string, Repo>
): VisibleWorktreeOptions {
  const defaultHostId = getSettingsFocusedExecutionHostId(state.settings)
  const windowKind = typeof window !== 'undefined' ? window.api?.ownership?.windowKind : undefined
  const thisWindowKey =
    windowKind === 'workspace' || windowKind === 'tab' ? MAIN_WINDOW_KEY : currentWindowKey()
  const actsAsMain = canHidePoppedOut({ effectiveWindowKey: thisWindowKey })
  const windowOwnership = getWindowOwnershipIndex()
  return {
    filterRepoIds: state.filterRepoIds,
    showSleepingWorkspaces: state.showSleepingWorkspaces,
    tabsByWorktree: state.tabsByWorktree,
    ptyIdsByTabId: state.ptyIdsByTabId,
    openChatHostsByWorktreeId: getOpenChatHostsByWorktreeId(
      state.unifiedTabsByWorktree,
      state.structuredChatSleptAtByPaneKey
    ),
    browserTabsByWorktree: state.browserTabsByWorktree,
    worktreeIdsWithLiveAgent: getWorktreeIdsWithLiveAgent(
      state.agentStatusByPaneKey,
      state.tabsByWorktree,
      Date.now()
    ),
    worktreeIdsWithStructuredChat: getWorktreeIdsWithStructuredChat(
      state.unifiedTabsByWorktree,
      state.structuredChatSleptAtByPaneKey
    ),
    windowOwnership,
    unusedBareStores: selectUnusedBareStores(state, windowOwnership),
    thisWindowKey,
    hidePoppedOutWorkspaces: state.hidePoppedOutWorkspaces === true && actsAsMain,
    hideDefaultBranchWorkspace: state.hideDefaultBranchWorkspace,
    hideAutomationGeneratedWorkspaces: state.hideAutomationGeneratedWorkspaces,
    hideCliCreatedWorkspaces: state.hideCliCreatedWorkspaces,
    hideDetachedHeadWorkspaces: state.hideDetachedHeadWorkspaces,
    hideWorkspacesFromOtherDevices: state.hideWorkspacesFromOtherDevices,
    pairedDeviceIdsByEnvironment: state.hideWorkspacesFromOtherDevices
      ? getPairedDeviceIdsByEnvironment(state.runtimeEnvironments, statuses)
      : EMPTY_PAIRED_DEVICE_IDS_BY_ENVIRONMENT,
    alwaysShowDefaultBranchWorkspace: state.alwaysShowDefaultBranchWorkspace,
    showOnlyRunningTerminals: state.showOnlyRunningTerminals,
    terminalHostState: state,
    showOnlyNeedsYou: state.showOnlyNeedsYou,
    worktreeNeedsYou: state.showOnlyNeedsYou
      ? createWorktreeNeedsYouReader(state.agentStatusByPaneKey.projection, Date.now())
      : undefined,
    findQuery: state.sidebarFindQuery,
    projectGrouping: getSidebarProjectGroupingFromState(state),
    repoMap,
    hiddenProjects: indexHiddenProjects(state.repos, defaultHostId),
    workspaceHostScope: state.workspaceHostScope,
    visibleWorkspaceHostIds: state.visibleWorkspaceHostIds,
    defaultHostId,
    worktreeLineageById: state.worktreeLineageById,
    lineageParentIdentities: selectSidebarLineageParentIdentities(state, statuses),
    preserveLineageParentOrder: state.sortBy === 'manual'
  }
}
