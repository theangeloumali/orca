import { useMemo } from 'react'
import { useShallow } from '@/store/shallow'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import type { WorkspaceNeedsYouReader } from '@/lib/workspace/sidebar-visibility/desktop-workspace-row-facts'
import { hasFolderOpenSessionOnHost } from '@/lib/workspace/sidebar-visibility/live-terminal-on-host'
import { getOpenChatHostsByWorktreeId } from '@/lib/workspace/sidebar-visibility/visible-worktree-activity-inputs'
import { selectHidesEmptyProjectGroups } from '@/lib/workspace/sidebar-visibility/sidebar-filter-actions'
import {
  selectPendingWorktreeCreationKeys,
  toPendingCreationRefs
} from './pending-worktree-creation-keys'
import type { FolderWorkspace } from '../../../../../../shared/folder-workspaces/folder-workspace-types'
import { getFolderWorkspaceHostIdentity } from '../../../../../../shared/folder-workspaces/folder-workspace-worktree'
import {
  withoutRelayedWslCopies,
  type RelayedWslCopies
} from '../../../../../../shared/remote-runtime/relay/relayed-wsl-listed-copies'
import type { ProjectGroup } from '../../../../../../shared/project/groups/project-group-types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { SidebarWorktreeFilters } from './use-filters'
import { windowProjectContentsReader } from './window-project-contents'
import type { filterFolderWorkspacesFromOtherDevices } from '../../../../../../shared/workspace-view/workspace-creator-visibility'
import {
  canHidePoppedOut,
  currentWindowKey
} from '@/lib/workspace/ownership/window-ownership-client'
import { useWindowOwnershipIndex } from '@/lib/workspace/ownership/window-ownership-index'
import {
  withoutPoppedOutFolderWorkspaces,
  withoutPoppedOutProjectGroups,
  withoutPoppedOutRepos
} from '../../../../../../shared/sidebar-list/windows/popped-out-workspace-filter'
import {
  filterProjectGroupsForVisibleHosts,
  filterReposForVisibleHosts,
  getVisibleSidebarHostIdSet
} from '../../../../../../shared/sidebar-list/hosts/host-filtering'
import { selectVisibleFolderWorkspaces } from '#shared/sidebar-list/folders/visible-folder-workspaces'
import type { SidebarLineageParentIdentities } from '#shared/sidebar-list/lineage/worktree-lineage-projection'
import type { Worktree } from '../../../../../../shared/worktree/types'

// Apply host/device scope consistently to repos, project groups and folder workspaces.
export function useSidebarHostVisibleScope(args: {
  filterState: SidebarWorktreeFilters['filterState']
  defaultHostId: ExecutionHostId
  repos: readonly Repo[]
  repoMap: ReadonlyMap<string, Repo>
  worktrees: readonly Worktree[]
  projectGroups: readonly ProjectGroup[]
  folderWorkspaces: readonly FolderWorkspace[]
  pairedDeviceIdsByEnvironment: Parameters<typeof filterFolderWorkspacesFromOtherDevices>[1]
  /** Listed under their bot instead (compute-visible-worktrees.ts). */
  botListedWorktreeIdentities?: ReadonlySet<string>
  /** The rows the list keeps; Active only keeps an idle folder they nest under. */
  listedWorktrees: readonly Worktree[]
  lineageParentIdentities: SidebarLineageParentIdentities | undefined
  /** Set only while Needs you is on. */
  workspaceNeedsYou?: WorkspaceNeedsYouReader
  relayedWslCopies?: RelayedWslCopies
}) {
  const {
    filterState,
    defaultHostId,
    repos,
    repoMap,
    worktrees,
    projectGroups,
    folderWorkspaces,
    pairedDeviceIdsByEnvironment,
    botListedWorktreeIdentities,
    lineageParentIdentities,
    workspaceNeedsYou,
    relayedWslCopies
  } = args
  const {
    visibleWorkspaceHostIds,
    workspaceHostScope,
    hideWorkspacesFromOtherDevices,
    showOnlyRunningTerminals,
    showOnlyNeedsYou,
    sidebarFindQuery: findQuery,
    hidePoppedOutWorkspaces: rawHidePoppedOutWorkspaces
  } = filterState
  const hidePoppedOutWorkspaces = rawHidePoppedOutWorkspaces === true && canHidePoppedOut()
  const ownershipIndex = useWindowOwnershipIndex()
  const thisWindowKey = currentWindowKey()
  // A joined string keeps the selection stable.
  const openFolderIdList = useAppStoreFields(
    [
      'repos',
      'worktreesByRepo',
      'wslHostStatuses',
      'tabsByWorktree',
      'ptyIdsByTabId',
      'unifiedTabsByWorktree',
      'structuredChatSleptAtByPaneKey'
    ],
    (s) =>
      showOnlyRunningTerminals
        ? folderWorkspaces
            .filter((folder) =>
              hasFolderOpenSessionOnHost(
                s,
                {
                  terminalTabs: s.tabsByWorktree,
                  livePtyIdsByTabId: s.ptyIdsByTabId,
                  openChatHostsByWorktreeId: getOpenChatHostsByWorktreeId(
                    s.unifiedTabsByWorktree,
                    s.structuredChatSleptAtByPaneKey
                  )
                },
                { folder, projectGroups, defaultHostId }
              )
            )
            .map((folder) => folder.id)
            .join('\n')
        : ''
  )
  const visibleHostIdSet = useMemo(
    () => getVisibleSidebarHostIdSet(visibleWorkspaceHostIds, workspaceHostScope),
    [visibleWorkspaceHostIds, workspaceHostScope]
  )
  const pendingCreationKeys = useAppStoreKey(
    'pendingWorktreeCreations',
    useShallow((creations) => selectPendingWorktreeCreationKeys(creations))
  )
  const hostRepos = useMemo(
    () => filterReposForVisibleHosts(repos, visibleHostIdSet, defaultHostId),
    [defaultHostId, repos, visibleHostIdSet]
  )
  const visibleReposForRows = useMemo(
    () =>
      withoutPoppedOutRepos(
        hostRepos,
        windowProjectContentsReader(
          worktrees,
          botListedWorktreeIdentities,
          repoMap,
          defaultHostId,
          toPendingCreationRefs(pendingCreationKeys)
        ),
        hidePoppedOutWorkspaces,
        ownershipIndex,
        defaultHostId,
        thisWindowKey
      ),
    [
      botListedWorktreeIdentities,
      defaultHostId,
      hidePoppedOutWorkspaces,
      hostRepos,
      ownershipIndex,
      pendingCreationKeys,
      repoMap,
      thisWindowKey,
      worktrees
    ]
  )
  // Only the listing rules read the listed rows, so other list changes leave this memo alone.
  const listedWorktrees = selectHidesEmptyProjectGroups({
    showOnlyRunningTerminals,
    showOnlyNeedsYou: showOnlyNeedsYou === true,
    sidebarFindQuery: findQuery
  })
    ? args.listedWorktrees
    : null
  const hostFolders = useMemo(() => {
    const openFolderIds = new Set(openFolderIdList.split('\n'))
    return selectVisibleFolderWorkspaces({
      folderWorkspaces,
      projectGroups,
      filters: { hideWorkspacesFromOtherDevices, showOnlyRunningTerminals, showOnlyNeedsYou },
      visibleHostIdSet,
      defaultHostId,
      pairedDeviceIdsByEnvironment,
      botListedIdentities: botListedWorktreeIdentities,
      hasOpenSession: (folder) => openFolderIds.has(folder.id),
      needsYou: workspaceNeedsYou
        ? (folder) => workspaceNeedsYou({ id: folderWorkspaceKey(folder.id) })
        : undefined,
      findQuery,
      listedWorktrees: listedWorktrees ?? [],
      lineageParentIdentities
    })
  }, [
    botListedWorktreeIdentities,
    defaultHostId,
    findQuery,
    folderWorkspaces,
    hideWorkspacesFromOtherDevices,
    lineageParentIdentities,
    listedWorktrees,
    pairedDeviceIdsByEnvironment,
    projectGroups,
    openFolderIdList,
    showOnlyNeedsYou,
    showOnlyRunningTerminals,
    visibleHostIdSet,
    workspaceNeedsYou
  ])
  const foldersHere = useMemo(
    () =>
      withoutPoppedOutFolderWorkspaces(
        hostFolders,
        hidePoppedOutWorkspaces,
        ownershipIndex,
        thisWindowKey
      ),
    [hidePoppedOutWorkspaces, hostFolders, ownershipIndex, thisWindowKey]
  )
  const visibleFolderWorkspacesForRows = useMemo(
    () => withoutRelayedWslCopies(foldersHere, getFolderWorkspaceHostIdentity, relayedWslCopies),
    [foldersHere, relayedWslCopies]
  )
  const visibleProjectGroupsForRows = useMemo(
    () =>
      withoutPoppedOutProjectGroups(
        filterProjectGroupsForVisibleHosts(projectGroups, visibleHostIdSet, defaultHostId),
        { repos: hostRepos, folderWorkspaces: hostFolders },
        { repos: visibleReposForRows, folderWorkspaces: foldersHere }
      ),
    [
      defaultHostId,
      foldersHere,
      hostFolders,
      hostRepos,
      projectGroups,
      visibleHostIdSet,
      visibleReposForRows
    ]
  )

  return { visibleReposForRows, visibleProjectGroupsForRows, visibleFolderWorkspacesForRows }
}
