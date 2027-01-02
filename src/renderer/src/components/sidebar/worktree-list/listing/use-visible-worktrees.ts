import { selectSidebarLineageParentIdentities } from '@/store/slices/worktrees/metadata/cross-store-lineage-parents'
import {
  indexHiddenProjects,
  NO_HIDDEN_PROJECTS
} from '../../../../../../shared/project/catalog/hidden-projects'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { shallow, useShallow } from '@/store/shallow'
import type { AppState } from '@/store/types'
import type { RuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { useAppStoreWithHostStatuses } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { getAgentStatusEpochNow } from '@/lib/agent-status/evidence/agent-status-epoch-clock'
import { createLiveAgentWorktreeIdsSelector } from '@/lib/workspace/activity/worktree-activity-state'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { WorktreeLineage } from '../../../../../../shared/worktree/lineage-types'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { ProjectGroupingModel } from '#shared/sidebar-list/sections/project-section-grouping'
import { createIncrementalVisibleWorktreesTracker } from './incremental-visible-worktrees'
import { useWorktreeNeedsYouReader } from './use-worktree-needs-you-reader'
import {
  EMPTY_PAIRED_DEVICE_IDS_BY_ENVIRONMENT,
  getPairedDeviceIdsByEnvironment
} from '../../../../../../shared/workspace-view/workspace-creator-visibility'
import {
  getOpenChatHostsByWorktreeId,
  getOwnLivePtyIdsByTabId,
  NO_OPEN_CHATS,
  getVisibleWorktreeBrowserActivityTabs,
  getVisibleWorktreeTerminalActivityTabs,
  getStructuredChatWorktreeIds,
  getWorktreeIdsWithLivePty
} from '@/lib/workspace/sidebar-visibility/visible-worktree-activity-inputs'
import type { WorkspaceSortBy as SortBy } from '../../../../../../shared/workspace-view/workspace-row-sort'
import type { SidebarWorktreeFilters } from './use-filters'
import { useReusedArrayIdentity } from '@/lib/list-interaction/use-reused-array-identity'
import { useSleepingSweepRetention } from '@/lib/workspace/sidebar-visibility/use-sleeping-sweep-retention'
import { useTerminalHostState } from './use-terminal-host-state'
import {
  selectUnusedBareStores,
  UNUSED_BARE_STORE_FIELDS
} from '@/lib/workspace/sidebar-visibility/unused-bare-stores'
import { useRelayedWslCopies } from '@/runtime/hosts/relayed-wsl-hosts/relayed-wsl-copies-in-use'
import { useBotHiddenWorktreeIdentities } from '@/components/bots/workspaces/use-bot-listed-worktree-identities'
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
  ignoreRelayedWslCopies?: boolean
}) {
  const {
    filterState,
    sortBy,
    sortedIds,
    repoMap,
    worktreeLineageById,
    defaultHostId,
    ignoreBotListed = false,
    ignoreHiddenProjects = false,
    ignoreRelayedWslCopies = false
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
    workspaceHostScope,
    sidebarFindQuery: findQuery
  } = filterState
  const worktreeNeedsYou = useWorktreeNeedsYouReader(showOnlyNeedsYou)
  const hidePoppedOutWorkspaces = rawHidePoppedOutWorkspaces === true && canHidePoppedOut()
  const worktreesByRepo = useAppStoreKey('worktreesByRepo')
  const botListedWorktreeIdentities = useBotHiddenWorktreeIdentities()
  const everyRelayedWslCopy = useRelayedWslCopies()
  const relayedWslCopies = ignoreRelayedWslCopies ? undefined : everyRelayedWslCopy
  const repos = useAppStoreKey('repos')
  const agentStatusEpoch = useAppStoreKey('agentStatusEpoch', (agentStatusEpoch) =>
    !showSleepingWorkspaces ? agentStatusEpoch : 0
  )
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
  const unusedBareStores = useAppStoreFields(UNUSED_BARE_STORE_FIELDS, (s) =>
    selectUnusedBareStores(s, ownershipIndex)
  )
  const thisWindowKey = currentWindowKey()
  const needsWindowOwnership = needsActivityMaps || hidePoppedOutWorkspaces
  const windowOwnershipForList = needsWindowOwnership ? ownershipIndex : undefined
  const thisWindowKeyForList = needsWindowOwnership ? thisWindowKey : undefined
  const tabsByWorktree = useAppStoreKey('tabsByWorktree', (tabsByWorktree) =>
    needsActivityMaps ? getVisibleWorktreeTerminalActivityTabs(tabsByWorktree) : null
  )
  const ptyIdsByTabId = useAppStoreKey(
    'ptyIdsByTabId',
    useShallow((ptyIdsByTabId) =>
      showOnlyRunningTerminals && tabsByWorktree
        ? getOwnLivePtyIdsByTabId(tabsByWorktree, ptyIdsByTabId)
        : null
    )
  )
  const terminalHostState = useTerminalHostState()
  const worktreeIdsWithLivePty = useAppStoreFields(['tabsByWorktree', 'ptyIdsByTabId'], (s) =>
    needsActivityMaps
      ? getWorktreeIdsWithLivePty(s.tabsByWorktree, s.ptyIdsByTabId)
      : EMPTY_WORKTREE_ID_SET
  )
  const browserTabsByWorktree = useAppStoreKey('browserTabsByWorktree', (browserTabsByWorktree) =>
    !showSleepingWorkspaces ? getVisibleWorktreeBrowserActivityTabs(browserTabsByWorktree) : null
  )
  const openChatHostsByWorktreeId = useAppStoreFields(
    ['unifiedTabsByWorktree', 'structuredChatSleptAtByPaneKey'],
    (s) =>
      showOnlyRunningTerminals
        ? getOpenChatHostsByWorktreeId(s.unifiedTabsByWorktree, s.structuredChatSleptAtByPaneKey)
        : NO_OPEN_CHATS
  )
  const worktreeIdsWithStructuredChat = useAppStoreFields(
    ['unifiedTabsByWorktree', 'structuredChatSleptAtByPaneKey'],
    (s) =>
      getStructuredChatWorktreeIds(
        showSleepingWorkspaces,
        s.unifiedTabsByWorktree,
        s.structuredChatSleptAtByPaneKey
      )
  )

  // Recompute on epoch, not every hook ping; key on the epoch too since ticks can share a millisecond sample.
  const [selectLiveAgentWorktreeIds] = useState(createLiveAgentWorktreeIdsSelector)
  const worktreeIdsWithLiveAgent = useAppStoreFields(
    ['agentStatusEpoch', 'agentStatusByPaneKey'],
    (s) =>
      showSleepingWorkspaces
        ? EMPTY_WORKTREE_ID_SET
        : selectLiveAgentWorktreeIds(s, tabsByWorktree, agentStatusNow)
  )
  const restoringWorktreeIds = useAppStoreFields(
    ['workspaceSessionReady', 'pendingReconnectWorktreeIds'],
    (s) =>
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
          openChatHostsByWorktreeId,
          worktreeIdsWithStructuredChat,
          worktreeIdsWithLiveAgent,
          sleepingSweepExemptWorktreeIds,
          botListedWorktreeIdentities: ignoreBotListed ? undefined : botListedWorktreeIdentities,
          terminalHostState,
          windowOwnership: windowOwnershipForList,
          thisWindowKey: thisWindowKeyForList,
          hidePoppedOutWorkspaces,
          relayedWslCopies,
          unusedBareStores,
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
      relayedWslCopies,
      unusedBareStores,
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
      openChatHostsByWorktreeId,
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
    workspaceNeedsYou: worktreeNeedsYou,
    relayedWslCopies
  }
}
