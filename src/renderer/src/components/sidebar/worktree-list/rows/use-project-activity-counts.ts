import { useMemo } from 'react'
import { useShallow } from '@/store/shallow'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { AppState } from '@/store/types'
import { useNow } from '@/lib/window-activity/use-now'
import { createAgentStatusEpochSelector } from '@/lib/agent-status/evidence/agent-status-epoch-selector'
import { getLiveAgentStatusByWorktreeId } from '@/lib/workspace/activity/worktree-activity-state'
import { getTabIdToWorktreeId } from '@/lib/workspace/tabs/tab-worktree-index'
import { isExecutionHostForWorktree } from '@/lib/workspace/ownership/qualified-worktree-execution-owner'
import { getAgentPaneExecutionHost } from '@/store/slices/agent-status/pane-authority/agent-pane-execution-host'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import { isFreshNonDoneAgentStatus } from '#shared/agent-status/contracts/agent-status-freshness'
import { resolveAgentStatusWorktreeId } from '#shared/agent-status/identity/agent-status-worktree-attribution'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import type { GroupHeaderRow } from '#shared/sidebar-list/row-types'
import {
  countHostAgentActivity,
  type HostAgentActivityCounts
} from '#shared/sidebar-list/hosts/host-agent-activity'
import {
  getVisibleWorktreeTerminalActivityTabs,
  type TerminalActivityTab
} from '@/lib/workspace/sidebar-visibility/visible-worktree-activity-inputs'
import {
  hasLiveTerminalOnHost,
  type TerminalHostState
} from '@/lib/workspace/sidebar-visibility/live-terminal-on-host'
import {
  createPaneOwnershipProjection,
  SEAM_PANE_OWNERSHIP_FIELDS
} from './project-activity-ownership'

export type ProjectActivityCounts = HostAgentActivityCounts & { terminals: number }
/** The workspace ids a header draws, per machine. */
export type HeaderWorkspaceScope = ReadonlyMap<ExecutionHostId, readonly string[]>
type PaneHostState = Parameters<typeof getAgentPaneExecutionHost>[0] & TerminalHostState
type TerminalTabs = Record<string, TerminalActivityTab[]>

const EMPTY_SCOPE: HeaderWorkspaceScope = new Map()

/** A machine section's header covers its own slice; any other header, every machine it lists. */
export function getHeaderWorkspaceScope(
  row: Pick<GroupHeaderRow, 'hostId' | 'hostWorktreeIds' | 'worktreeIds'>
): HeaderWorkspaceScope {
  if (row.hostId === undefined) {
    return row.hostWorktreeIds ?? EMPTY_SCOPE
  }
  return new Map([[row.hostId, row.hostWorktreeIds?.get(row.hostId) ?? row.worktreeIds ?? []]])
}

/** Workspace ids repeat across machines, so an agent counts only where its pane runs. */
function liveAgentsOnHost(
  state: PaneHostState,
  agents: readonly (readonly [string, AgentStatusEntry])[],
  hostId: ExecutionHostId,
  terminalTabs: TerminalTabs,
  now: number
) {
  const worktreeIdByTabId = getTabIdToWorktreeId(terminalTabs)
  const onHost = agents.filter(([paneKey, entry]) => {
    const worktreeId = resolveAgentStatusWorktreeId(entry, worktreeIdByTabId)
    return (
      worktreeId !== null &&
      isExecutionHostForWorktree(
        state,
        worktreeId,
        hostId,
        getAgentPaneExecutionHost(state, paneKey, entry)
      )
    )
  })
  return getLiveAgentStatusByWorktreeId(new Map(onHost), terminalTabs, now)
}

/** Agents by state, plus workspaces that still hold a live terminal, summed over the header's machines. */
export function countHeaderActivity(
  state: PaneHostState,
  agentStatusByPaneKey: ReadonlyMap<string, AgentStatusEntry>,
  scope: HeaderWorkspaceScope,
  terminalTabs: TerminalTabs,
  ptyIdsByTabId: Record<string, string[]>,
  now: number
): ProjectActivityCounts {
  const fresh = [...agentStatusByPaneKey].filter(([, entry]) =>
    isFreshNonDoneAgentStatus(entry, now)
  )
  const totals: ProjectActivityCounts = { needsYou: 0, working: 0, terminals: 0 }
  for (const [hostId, ids] of scope) {
    const agents = countHostAgentActivity(
      ids,
      liveAgentsOnHost(state, fresh, hostId, terminalTabs, now)
    )
    totals.needsYou += agents.needsYou
    totals.working += agents.working
    totals.terminals += ids.filter((id) =>
      hasLiveTerminalOnHost(state, terminalTabs, ptyIdsByTabId, id, hostId)
    ).length
  }
  return totals
}

/** A header's live activity; recomputes on agent-status epochs, scope, pane ownership or PTY changes and a 30s clock. */
export function useProjectActivityCounts(scope: HeaderWorkspaceScope): ProjectActivityCounts {
  // Same freshness clock as the workspace cards, so header and rows expire stale agents together.
  const now = useNow(30_000)
  const { selectOwnership, select } = useMemo(
    () => ({
      selectOwnership: createPaneOwnershipProjection(),
      select: createAgentStatusEpochSelector(
        (
          // Typed down to the epoch-keyed agent map; every other read goes through a cache input.
          state: Pick<AppState, 'agentStatusEpoch' | 'agentStatusByPaneKey'>,
          ownership: PaneHostState,
          headerScope: HeaderWorkspaceScope,
          terminalTabs: TerminalTabs,
          clock: number
        ) =>
          countHeaderActivity(
            ownership,
            state.agentStatusByPaneKey,
            headerScope,
            terminalTabs,
            ownership.ptyIdsByTabId,
            clock
          )
      )
    }),
    []
  )
  return useAppStoreFields(
    ['agentStatusEpoch', 'agentStatusByPaneKey', 'tabsByWorktree', ...SEAM_PANE_OWNERSHIP_FIELDS],
    useShallow((state) =>
      select(
        state,
        selectOwnership(state),
        scope,
        // Title writes replace the raw tab map; the id-only projection keeps its identity.
        getVisibleWorktreeTerminalActivityTabs(state.tabsByWorktree),
        now
      )
    )
  )
}
