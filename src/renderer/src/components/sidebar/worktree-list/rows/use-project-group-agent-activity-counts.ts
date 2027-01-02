import { useMemo } from 'react'
import { useShallow } from '@/store/shallow'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import type { AppState } from '@/store/types'
import { useNow } from '@/lib/window-activity/use-now'
import { createAgentStatusEpochSelector } from '@/lib/agent-status/evidence/agent-status-epoch-selector'
import { getLiveAgentStatusByWorktreeId } from '@/lib/workspace/activity/worktree-activity-state'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import type { Repo } from '#shared/repository/repo-types'
import type { Worktree } from '#shared/worktree/types'
import type { FolderWorkspace } from '#shared/folder-workspaces/folder-workspace-types'
import { isRepoHidden } from '#shared/project/catalog/hidden-projects'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import {
  countHostAgentActivity,
  type HostAgentActivityCounts
} from '#shared/sidebar-list/hosts/host-agent-activity'
import { getDescendantGroupIds } from '#shared/project/groups/project-group-descendants'
import {
  getRepoExecutionHostId,
  getSettingsFocusedExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import {
  createRepoRowExecutionHostLookup,
  resolveWorktreeExecutionHost
} from '#shared/execution-host/worktree-execution-host-resolution'
import type { ProjectGroup } from '#shared/project/groups/project-group-types'
import { getFolderWorkspaceExecutionHostIdForRows } from '#shared/sidebar-list/hosts/host-filtering'
import type { HeaderWorkspaceScope } from './use-project-activity'

type ProjectGroupWorkspaceSources = {
  repos: readonly (Pick<Repo, 'id'> &
    Partial<Pick<Repo, 'projectGroupId' | 'hiddenAt' | 'connectionId' | 'executionHostId'>>)[]
  workspacesByRepoId: Readonly<Record<string, readonly Pick<Worktree, 'id' | 'hostId'>[]>>
  folderEntries: readonly (Pick<FolderWorkspace, 'id' | 'projectGroupId'> &
    Partial<Pick<FolderWorkspace, 'connectionId' | 'executionHostId'>>)[]
  projectGroups?: readonly Pick<ProjectGroup, 'id' | 'connectionId' | 'executionHostId'>[]
  defaultHostId?: ExecutionHostId
}

/** The group and every subgroup beneath it, as the sidebar draws them. */
export function useProjectGroupSubtreeIds(groupId: string): ReadonlySet<string> {
  const projectGroups = useAppStoreKey('projectGroups')
  return useMemo(
    () => new Set([groupId, ...getDescendantGroupIds(groupId, projectGroups)]),
    [groupId, projectGroups]
  )
}

export function collectProjectGroupWorkspaceIds(
  subtreeGroupIds: ReadonlySet<string>,
  sources: ProjectGroupWorkspaceSources
): string[] {
  return [...collectProjectGroupWorkspaceScope(subtreeGroupIds, sources).values()].flat()
}

export function collectProjectGroupWorkspaceScope(
  subtreeGroupIds: ReadonlySet<string>,
  sources: ProjectGroupWorkspaceSources
): HeaderWorkspaceScope {
  const idsByHost = new Map<ExecutionHostId, string[]>()
  const groupById = new Map(sources.projectGroups?.map((group) => [group.id, group]))
  const addWorkspace = (hostId: ExecutionHostId, worktreeId: string): void => {
    const hostWorktreeIds = idsByHost.get(hostId)
    if (hostWorktreeIds) {
      hostWorktreeIds.push(worktreeId)
    } else {
      idsByHost.set(hostId, [worktreeId])
    }
  }
  const ownerLookup = createRepoRowExecutionHostLookup(sources.repos)
  for (const repo of sources.repos) {
    if (!isRepoHidden(repo) && repo.projectGroupId && subtreeGroupIds.has(repo.projectGroupId)) {
      // Why per host: another machine's copy shares the id; an unstamped worktree takes its repo's host.
      const hostId = getRepoExecutionHostId(repo)
      for (const worktree of sources.workspacesByRepoId[repo.id] ?? []) {
        const owner = resolveWorktreeExecutionHost(ownerLookup, {
          repoId: repo.id,
          hostId: worktree.hostId
        })
        if (owner.kind === 'resolved' && owner.hostId === hostId) {
          addWorkspace(hostId, worktree.id)
        }
      }
    }
  }
  for (const folderWorkspace of sources.folderEntries) {
    if (subtreeGroupIds.has(folderWorkspace.projectGroupId)) {
      addWorkspace(
        getFolderWorkspaceExecutionHostIdForRows({
          folderWorkspace,
          projectGroup: groupById.get(folderWorkspace.projectGroupId),
          defaultHostId: sources.defaultHostId ?? LOCAL_EXECUTION_HOST_ID
        }),
        folderWorkspaceKey(folderWorkspace.id)
      )
    }
  }
  return idsByHost
}

export function useProjectGroupWorkspaceScope(
  subtreeGroupIds: ReadonlySet<string>
): HeaderWorkspaceScope {
  const repos = useAppStoreKey('repos')
  const workspacesByRepoId = useAppStoreFields(['worktreesByRepo'], selectWorktreesByRepo)
  const folderEntries = useAppStoreFields(['folderWorkspaces'], selectFolderWorkspaces)
  const projectGroups = useAppStoreKey('projectGroups')
  const defaultHostId = useAppStoreKey('settings', getSettingsFocusedExecutionHostId)
  return useMemo(
    () =>
      collectProjectGroupWorkspaceScope(subtreeGroupIds, {
        repos,
        workspacesByRepoId,
        folderEntries,
        projectGroups,
        defaultHostId
      }),
    [subtreeGroupIds, repos, workspacesByRepoId, folderEntries, projectGroups, defaultHostId]
  )
}

/** Live working / needs-you counts for a group subtree; recomputes on agent-status epochs and a 30s clock. */
export function useProjectGroupAgentActivityCounts(
  subtreeGroupIds: ReadonlySet<string>
): HostAgentActivityCounts {
  // Same freshness clock as the workspace cards, so the header and its rows expire stale agents together.
  const now = useNow(30_000)
  const select = useMemo(
    () =>
      createAgentStatusEpochSelector(
        (
          state: Pick<AppState, 'agentStatusEpoch' | 'agentStatusByPaneKey'>,
          groupIds: ReadonlySet<string>,
          repos: AppState['repos'],
          worktreesByRepo: AppState['worktreesByRepo'],
          folderWorkspaces: AppState['folderWorkspaces'],
          tabsByWorktree: AppState['tabsByWorktree'],
          clock: number
        ) =>
          countHostAgentActivity(
            collectProjectGroupWorkspaceIds(groupIds, {
              repos,
              workspacesByRepoId: worktreesByRepo,
              folderEntries: folderWorkspaces
            }),
            getLiveAgentStatusByWorktreeId(state.agentStatusByPaneKey, tabsByWorktree, clock)
          )
      ),
    []
  )
  return useAppStoreFields(
    [
      'agentStatusEpoch',
      'agentStatusByPaneKey',
      'repos',
      'worktreesByRepo',
      'folderWorkspaces',
      'tabsByWorktree'
    ],
    useShallow((state) =>
      select(
        state,
        subtreeGroupIds,
        state.repos,
        selectWorktreesByRepo(state),
        selectFolderWorkspaces(state),
        state.tabsByWorktree,
        now
      )
    )
  )
}
