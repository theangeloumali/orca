import { useMemo } from 'react'
import { useShallow } from '@/store/shallow'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { AppState } from '@/store/types'
import { useNow } from '@/lib/window-activity/use-now'
import { createAgentStatusEpochSelector } from '@/lib/agent-status/evidence/agent-status-epoch-selector'
import { getLiveAgentStatusByWorktreeId } from '@/lib/workspace/activity/worktree-activity-state'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import {
  collectHostWorkspaceIds,
  countHostAgentActivity,
  type HostAgentActivityCounts
} from '#shared/sidebar-list/hosts/host-agent-activity'

/** Live working / needs-you counts for one machine; recomputes on agent-status epochs and a 30s clock. */
export function useHostAgentActivityCounts(
  hostId: ExecutionHostId,
  defaultHostId: ExecutionHostId
): HostAgentActivityCounts {
  // Same freshness clock as the workspace cards, so the header and its rows expire stale agents together.
  const now = useNow(30_000)
  const select = useMemo(
    () =>
      createAgentStatusEpochSelector(
        (
          state: Pick<
            AppState,
            'agentStatusEpoch' | 'agentStatusByPaneKey' | 'repos' | 'projectGroups'
          >,
          host: ExecutionHostId,
          defaultHost: ExecutionHostId,
          worktreesByRepo: AppState['worktreesByRepo'],
          folderWorkspaces: AppState['folderWorkspaces'],
          tabsByWorktree: AppState['tabsByWorktree'],
          clock: number
        ) =>
          countHostAgentActivity(
            collectHostWorkspaceIds(
              {
                worktreesByRepo,
                repos: state.repos,
                folderWorkspaces,
                projectGroups: state.projectGroups
              },
              host,
              defaultHost
            ),
            getLiveAgentStatusByWorktreeId(state.agentStatusByPaneKey, tabsByWorktree, clock)
          )
      ),
    []
  )
  return useAppStoreFields(
    [
      'agentStatusEpoch',
      'agentStatusByPaneKey',
      'worktreesByRepo',
      'repos',
      'folderWorkspaces',
      'projectGroups',
      'tabsByWorktree'
    ],
    useShallow((state) =>
      select(
        state,
        hostId,
        defaultHostId,
        selectWorktreesByRepo(state),
        selectFolderWorkspaces(state),
        state.tabsByWorktree,
        now
      )
    )
  )
}
