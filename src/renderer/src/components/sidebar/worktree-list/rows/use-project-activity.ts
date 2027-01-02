import { useMemo } from 'react'
import { useShallow } from '@/store/shallow'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import type { GroupHeaderRow, LineageChildRef } from '#shared/sidebar-list/row-types'
import type { WorktreeStatus } from '#shared/worktree/row-display/worktree-status-rollup'
import {
  countLiveTerminalsOnHost,
  countOpenChatsOnHost,
  type OpenSessionSources,
  type TerminalHostState
} from '@/lib/workspace/sidebar-visibility/live-terminal-on-host'
import {
  getOpenChatHostsByWorktreeId,
  getVisibleWorktreeTerminalActivityTabs
} from '@/lib/workspace/sidebar-visibility/visible-worktree-activity-inputs'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { useHostScopedWorktreeActivityStatuses } from '../../workspace-card/activity/use-worktree-activity-statuses'

export type HeaderWorkspaceScope = ReadonlyMap<ExecutionHostId, readonly string[]>
type OpenSessionCounts = { chats: number; terminals: number }
type ProjectActivity = OpenSessionCounts & { status: WorktreeStatus }

const EMPTY_SCOPE: HeaderWorkspaceScope = new Map()
const STATUSES_BY_URGENCY: readonly WorktreeStatus[] = [
  'permission',
  'failed',
  'working',
  'monitoring'
]

export function getHeaderWorkspaceScope(
  row: Pick<GroupHeaderRow, 'hostId' | 'hostWorktreeIds' | 'worktreeIds'>
): HeaderWorkspaceScope {
  if (row.hostId === undefined) {
    return row.hostWorktreeIds ?? EMPTY_SCOPE
  }
  return new Map([[row.hostId, row.hostWorktreeIds?.get(row.hostId) ?? row.worktreeIds ?? []]])
}

export function countOpenSessions(
  state: TerminalHostState,
  scope: HeaderWorkspaceScope,
  sources: OpenSessionSources
): OpenSessionCounts {
  const counts: OpenSessionCounts = { chats: 0, terminals: 0 }
  for (const [hostId, worktreeIds] of scope) {
    for (const worktreeId of worktreeIds) {
      counts.chats += countOpenChatsOnHost(
        state,
        sources.openChatHostsByWorktreeId,
        worktreeId,
        hostId
      )
      counts.terminals += countLiveTerminalsOnHost(
        state,
        sources.terminalTabs,
        sources.livePtyIdsByTabId,
        worktreeId,
        hostId
      )
    }
  }
  return counts
}

export function strongestProjectStatus(
  statuses: Iterable<WorktreeStatus>,
  hasOpenSession: boolean
): WorktreeStatus {
  const present = new Set(statuses)
  return (
    STATUSES_BY_URGENCY.find((status) => present.has(status)) ??
    (hasOpenSession ? 'active' : 'inactive')
  )
}

function createOpenSessionCounter(scope: HeaderWorkspaceScope) {
  let previous: { inputs: readonly unknown[]; counts: OpenSessionCounts } | null = null
  return (state: TerminalHostState, sources: OpenSessionSources): OpenSessionCounts => {
    const inputs = [...Object.values(state), ...Object.values(sources)]
    if (previous && inputs.every((input, index) => input === previous?.inputs[index])) {
      return previous.counts
    }
    const counts = countOpenSessions(state, scope, sources)
    previous = { inputs, counts }
    return counts
  }
}

export function useOpenSessionCounts(scope: HeaderWorkspaceScope): OpenSessionCounts {
  const countSessions = useMemo(() => createOpenSessionCounter(scope), [scope])
  return useAppStoreFields(
    [
      'tabsByWorktree',
      'ptyIdsByTabId',
      'unifiedTabsByWorktree',
      'structuredChatSleptAtByPaneKey',
      'repos',
      'worktreesByRepo',
      'wslHostStatuses'
    ],
    useShallow((state) =>
      countSessions(
        {
          repos: state.repos,
          worktreesByRepo: selectWorktreesByRepo(state),
          wslHostStatuses: state.wslHostStatuses
        },
        {
          terminalTabs: getVisibleWorktreeTerminalActivityTabs(state.tabsByWorktree),
          livePtyIdsByTabId: state.ptyIdsByTabId,
          openChatHostsByWorktreeId: getOpenChatHostsByWorktreeId(
            state.unifiedTabsByWorktree,
            state.structuredChatSleptAtByPaneKey
          )
        }
      )
    )
  )
}

export function useProjectActivity(scope: HeaderWorkspaceScope): ProjectActivity {
  const workspaceRefs = useMemo<LineageChildRef[]>(
    () => [...scope].flatMap(([hostId, ids]) => ids.map((id) => ({ id, hostId }))),
    [scope]
  )
  const statuses = useHostScopedWorktreeActivityStatuses(workspaceRefs)
  const counts = useOpenSessionCounts(scope)
  const status = strongestProjectStatus(statuses.values(), counts.chats + counts.terminals > 0)
  return { ...counts, status }
}
