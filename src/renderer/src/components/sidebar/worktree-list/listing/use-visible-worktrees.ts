import { selectSidebarLineageParentIdentities } from '@/store/slices/worktrees/metadata/cross-store-lineage-parents'
import {
  indexHiddenProjects,
  NO_HIDDEN_PROJECTS
} from '../../../../../../shared/project/catalog/hidden-projects'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { shallow } from '@/store/shallow'
import type { AppState } from '@/store/types'
import type { RuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { useAppStoreWithHostStatuses } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { useAppStore } from '@/store/index'
import { getAgentStatusEpochNow } from '@/lib/agent-status/evidence/agent-status-epoch-clock'
import { createLiveAgentWorktreeIdsSelector } from '@/lib/workspace/activity/worktree-activity-state'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { WorktreeLineage } from '../../../../../../shared/worktree/lineage-types'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { ProjectGroupingModel } from '../../../../../../shared/sidebar-list/sections/project-section-grouping'
import './visible-worktrees'
import { createIncrementalVisibleWorktreesTracker } from './incremental-visible-worktrees'
import { useWorktreeNeedsYouReader } from './use-worktree-needs-you-reader'
import {
  EMPTY_PAIRED_DEVICE_IDS_BY_ENVIRONMENT,
  getPairedDeviceIdsByEnvironment
} from '../../../../../../shared/workspace-view/workspace-creator-visibility'
import {
  getVisibleWorktreeBrowserActivityTabs,
  getVisibleWorktreeTerminalActivityTabs,
  getStructuredChatWorktreeIds,
  getWorktreeIdsWithLivePty
} from './visible-worktree-activity-inputs'
import type { WorkspaceSortBy as SortBy } from '../../../../../../shared/workspace-view/workspace-row-sort'
import type { SidebarWorktreeFilters } from './use-filters'
import { useReusedArrayIdentity } from './use-reused-array-identity'
import { useSleepingSweepRetention } from './use-sleeping-sweep-retention'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { useTerminalHostState } from './use-terminal-host-state'
import { useBotListedWorktreeIdentities } from '@/components/bots/use-bot-listed-worktree-identities'
import {
  canHidePoppedOut,
  currentWindowKey
} from '@/lib/workspace/ownership/window-ownership-client'
import { useWindowOwnershipIndex } from '@/lib/workspace/ownership/window-ownership-index'
import {
  readHiddenVmCheckouts,
  subscribeHiddenVmCheckouts
} from '@/runtime/ephemeral-vm/vm-create-hidden-checkouts'

const EMPTY_WORKTREE_ID_SET: ReadonlySet<string> = new Set()
const EMPTY_WORKTREE_IDS: readonly string[] = []

function createSidebarPairedDeviceIdsSelector(enabled: boolean) {
  let inputs: readonly unknown[] = []
  let result = EMPTY_PAIRED_DEVICE_IDS_BY_ENVIRONMENT
  return (state: AppState, statuses: RuntimeStatuses): ReadonlyMap<string, string> => {
    if (!enabled) {
      return EMPTY_PAIRED_DEVICE_IDS_BY_ENVIRONMENT
    }
    const nextInputs = [state.runtimeEnvironments, statuses]
    if (shallow(inputs, nextInputs)) {
      return result
    }
    inputs = nextInputs
    const next = getPairedDeviceIdsByEnvironment(state.runtimeEnvironments, statuses)
    if (!shallow(result, next)) {
      result = next
    }
    return result
  }
}

// Share visibility filtering with shortcuts so displayed order and Cmd+1–9 numbering agree.
export function useVisibleSidebarWorktrees(args: {
  filterState: SidebarWorktreeFilters['filterState']
  sortBy: SortBy
  sortedIds: string[]
  repoMap: Map<string, Repo>
  worktreeLineageById: Record<string, WorktreeLineage>
  /** Pass only focused host so unrelated settings writes cannot invalidate the full workspace scan. */
  defaultHostId: ExecutionHostId
  agentSendTargetWorktreeId: string | null
  projectGrouping?: ProjectGroupingModel
  ignoreBotListed?: boolean
  ignoreHiddenProjects?: boolean
}) {
  const {
    filterState,
    sortBy,
    sortedIds,
    repoMap,
    worktreeLineageById,
    defaultHostId,
    ignoreBotListed = false,
    ignoreHiddenProjects = false
  } = args
  const {
    showSleepingWorkspaces,
    filterRepoIds,
    hideDefaultBranchWorkspace,
    hideAutomationGeneratedWorkspaces,
    hideCliCreatedWorkspaces,
    hideDetachedHeadWorkspaces,
    hideWorkspacesFromOtherDevices,
    hidePoppedOutWorkspaces: rawHidePoppedOutWorkspaces,
    alwaysShowDefaultBranchWorkspace,
    showOnlyRunningTerminals,
    showOnlyNeedsYou,
    visibleWorkspaceHostIds,
    workspaceHostScope
  } = filterState
  const findQuery = useAppStore((s) => s.sidebarFindQuery)
  const worktreeNeedsYou = useWorktreeNeedsYouReader(showOnlyNeedsYou)
  const hidePoppedOutWorkspaces = rawHidePoppedOutWorkspaces === true && canHidePoppedOut()
  const worktreesByRepo = useAppStore((s) => selectWorktreesByRepo(s))
  const botListedWorktreeIdentities = useBotListedWorktreeIdentities()
  const repos = useAppStore((s) => s.repos)
  const agentStatusEpoch = useAppStore((s) => (!showSleepingWorkspaces ? s.agentStatusEpoch : 0))
  // Opt-out lists must skip the clock so they cannot evict the sample shared by live lists.
  const agentStatusNow = showSleepingWorkspaces ? 0 : getAgentStatusEpochNow(agentStatusEpoch)
  const selectPairedDevices = useMemo(
    () => createSidebarPairedDeviceIdsSelector(hideWorkspacesFromOtherDevices),
    [hideWorkspacesFromOtherDevices]
  )
  const pairedDeviceIdsByEnvironment = useAppStoreWithHostStatuses(selectPairedDevices)
  const lineageParentIdentities = useAppStoreWithHostStatuses(selectSidebarLineageParentIdentities)

  // Sleeping-shown visibility never reads activity maps; Active still reads live PTYs per tab.
  const needsActivityMaps = !showSleepingWorkspaces || showOnlyRunningTerminals
  const ownershipIndex = useWindowOwnershipIndex()
  const thisWindowKey = currentWindowKey()
  const needsWindowOwnership = needsActivityMaps || hidePoppedOutWorkspaces
  const windowOwnershipForList = needsWindowOwnership ? ownershipIndex : undefined
  const thisWindowKeyForList = needsWindowOwnership ? thisWindowKey : undefined
  const tabsByWorktree = useAppStore((s) =>
    needsActivityMaps ? getVisibleWorktreeTerminalActivityTabs(s.tabsByWorktree) : null
  )
  // Active only reads which host owns each tab's PTY; everyone else keeps the memoized live-PTY set.
  // oxlint-disable-next-line app-store-performance/no-whole-hot-map-selector -- Active only needs every tab's PTY host
  const ptyIdsByTabId = useAppStore((s) => (showOnlyRunningTerminals ? s.ptyIdsByTabId : null))
  const terminalHostState = useTerminalHostState()
  const worktreeIdsWithLivePty = useAppStore((s) =>
    needsActivityMaps
      ? getWorktreeIdsWithLivePty(s.tabsByWorktree, s.ptyIdsByTabId)
      : EMPTY_WORKTREE_ID_SET
  )
  const browserTabsByWorktree = useAppStore((s) =>
    !showSleepingWorkspaces ? getVisibleWorktreeBrowserActivityTabs(s.browserTabsByWorktree) : null
  )
  const worktreeIdsWithStructuredChat = useAppStore((s) =>
    getStructuredChatWorktreeIds(
      showSleepingWorkspaces,
      s.unifiedTabsByWorktree,
      s.structuredChatSleptAtByPaneKey
    )
  )

  // Recompute on epoch, not every hook ping; key on the epoch too since ticks can share a millisecond sample.
  const [selectLiveAgentWorktreeIds] = useState(createLiveAgentWorktreeIdsSelector)
  const worktreeIdsWithLiveAgent = useAppStore((s) =>
    showSleepingWorkspaces
      ? EMPTY_WORKTREE_ID_SET
      : selectLiveAgentWorktreeIds(s, tabsByWorktree, agentStatusNow)
  )
  const restoringWorktreeIds = useAppStore((s) =>
    !showSleepingWorkspaces && !s.workspaceSessionReady
      ? s.pendingReconnectWorktreeIds
      : EMPTY_WORKTREE_IDS
  )
  const sleepingSweepExemptWorktreeIds = useSleepingSweepRetention({
    enabled: !showSleepingWorkspaces,
    worktreesByRepo,
    restoringWorktreeIds,
    tabsByWorktree,
    ptyIdsByTabId,
    worktreeIdsWithLivePty,
    browserTabsByWorktree,
    worktreeIdsWithLiveAgent,
    worktreeIdsWithStructuredChat
  })

  const hiddenProjects = useMemo(
    () => (ignoreHiddenProjects ? NO_HIDDEN_PROJECTS : indexHiddenProjects(repos, defaultHostId)),
    [ignoreHiddenProjects, repos, defaultHostId]
  )
  const preserveLineageParentOrder = sortBy === 'manual'
  const hiddenVmCheckouts = useSyncExternalStore(subscribeHiddenVmCheckouts, readHiddenVmCheckouts)
  const [visibleTracker] = useState(createIncrementalVisibleWorktreesTracker)
  const visibleState = useMemo(
    () =>
      visibleTracker.advance(
        worktreesByRepo,
        sortedIds,
        {
          filterRepoIds,
          showSleepingWorkspaces,
          tabsByWorktree,
          ptyIdsByTabId,
          worktreeIdsWithLivePty,
          browserTabsByWorktree,
          worktreeIdsWithStructuredChat,
          worktreeIdsWithLiveAgent,
          sleepingSweepExemptWorktreeIds,
          botListedWorktreeIdentities: ignoreBotListed ? undefined : botListedWorktreeIdentities,
          terminalHostState,
          windowOwnership: windowOwnershipForList,
          thisWindowKey: thisWindowKeyForList,
          hidePoppedOutWorkspaces,
          hideDefaultBranchWorkspace,
          hideAutomationGeneratedWorkspaces,
          hideCliCreatedWorkspaces,
          hideDetachedHeadWorkspaces,
          hideWorkspacesFromOtherDevices,
          pairedDeviceIdsByEnvironment,
          alwaysShowDefaultBranchWorkspace,
          showOnlyRunningTerminals,
          showOnlyNeedsYou,
          worktreeNeedsYou,
          findQuery,
          projectGrouping: args.projectGrouping,
          repoMap,
          hiddenProjects,
          workspaceHostScope,
          visibleWorkspaceHostIds,
          defaultHostId,
          worktreeLineageById,
          lineageParentIdentities,
          preserveLineageParentOrder,
          // Both sorts rank by host identity (use-sort-order.ts).
          sortedByHostIdentity: true,
          forcedVisibleWorktreeIds: args.agentSendTargetWorktreeId
            ? [args.agentSendTargetWorktreeId]
            : undefined
        },
        hiddenVmCheckouts
      ),
    [
      visibleTracker,
      hiddenVmCheckouts,
      args.agentSendTargetWorktreeId,
      worktreeIdsWithLiveAgent,
      sleepingSweepExemptWorktreeIds,
      windowOwnershipForList,
      thisWindowKeyForList,
      hidePoppedOutWorkspaces,
      ignoreBotListed,
      botListedWorktreeIdentities,
      terminalHostState,
      filterRepoIds,
      showSleepingWorkspaces,
      hideDefaultBranchWorkspace,
      hideAutomationGeneratedWorkspaces,
      hideCliCreatedWorkspaces,
      hideDetachedHeadWorkspaces,
      hideWorkspacesFromOtherDevices,
      alwaysShowDefaultBranchWorkspace,
      showOnlyRunningTerminals,
      showOnlyNeedsYou,
      worktreeNeedsYou,
      findQuery,
      args.projectGrouping,
      workspaceHostScope,
      visibleWorkspaceHostIds,
      defaultHostId,
      repoMap,
      hiddenProjects,
      tabsByWorktree,
      ptyIdsByTabId,
      worktreeIdsWithLivePty,
      browserTabsByWorktree,
      sortedIds,
      preserveLineageParentOrder,
      worktreeLineageById,
      lineageParentIdentities,
      worktreesByRepo,
      pairedDeviceIdsByEnvironment,
      worktreeIdsWithStructuredChat
    ]
  )
  // Why effect: React can replay or discard render, so commit incremental state only after commit.
  useEffect(() => {
    visibleTracker.commit(visibleState)
  }, [visibleTracker, visibleState])
  // Reuse equal visibility results across epochs to avoid churning the entire row-model chain.
  const visibleWorktrees = useReusedArrayIdentity(visibleState.visibleWorktrees)

  return {
    visibleWorktrees,
    pairedDeviceIdsByEnvironment,
    botListedWorktreeIdentities,
    lineageParentIdentities,
    workspaceNeedsYou: worktreeNeedsYou
  }
}
