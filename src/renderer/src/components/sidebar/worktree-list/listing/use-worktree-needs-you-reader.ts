import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { getAgentStatusEpochNow } from '@/lib/agent-status/evidence/agent-status-epoch-clock'
import {
  createWorktreeNeedsYouReader,
  type WorkspaceNeedsYouReader
} from '@/lib/workspace/sidebar-visibility/desktop-workspace-row-facts'

/** The Needs you reader the sidebar and the board share; re-read on each agent-status epoch while on. */
export function useWorktreeNeedsYouReader(
  showOnlyNeedsYou: boolean | undefined
): WorkspaceNeedsYouReader | undefined {
  const projection = useAppStoreKey('agentStatusByPaneKey', (agentStatusByPaneKey) =>
    showOnlyNeedsYou ? agentStatusByPaneKey.projection : null
  )
  const epoch = useAppStoreKey('agentStatusEpoch', (agentStatusEpoch) =>
    showOnlyNeedsYou ? agentStatusEpoch : 0
  )
  return useMemo(
    () =>
      projection
        ? createWorktreeNeedsYouReader(projection, getAgentStatusEpochNow(epoch))
        : undefined,
    [projection, epoch]
  )
}
