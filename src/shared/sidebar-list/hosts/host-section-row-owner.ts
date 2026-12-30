import {
  getRepoExecutionHostIdOrDefault,
  getWorktreeExecutionHostId,
  type ExecutionHostId
} from '../../execution-host/execution-host'
import type { Row } from '../row-types'
import { getFolderWorkspaceHostId } from './folder-workspace-host-id'
import type { HostHeaderRow, HostSectionOption } from './host-section-rows'

export function getRowHostId(row: Row, defaultHostId: ExecutionHostId): ExecutionHostId | null {
  switch (row.type) {
    case 'item':
      return getWorktreeExecutionHostId(row.worktree, row.repo, defaultHostId)
    case 'imported-worktrees-card':
      return row.placement === 'all-projects'
        ? row.hostId
        : getRepoExecutionHostIdOrDefault(row.repo, defaultHostId)
    case 'pending-creation':
    case 'new-external-worktrees-inbox':
      return getRepoExecutionHostIdOrDefault(row.repo, defaultHostId)
    case 'folder-workspace':
      return getFolderWorkspaceHostId(row.folderWorkspace, row.projectGroup, defaultHostId)
    case 'project-window-marker':
      return row.hostId
    case 'header':
      return row.repo ? getRepoExecutionHostIdOrDefault(row.repo, defaultHostId) : null
  }
}

export function buildHostHeaderRow(
  host: HostSectionOption,
  defaultHostId: ExecutionHostId,
  collapsed: boolean,
  summary: Pick<HostHeaderRow, 'count' | 'collapsedHeaderKeys'>
): HostHeaderRow {
  return {
    type: 'host-header',
    key: `host:${host.id}`,
    hostId: host.id,
    defaultHostId,
    kind: host.kind,
    label: host.label,
    isDefaultLocalLabel: host.isDefaultLocalLabel,
    detail: host.detail,
    health: host.health,
    compatibility: host.compatibility,
    ...(host.blockedReason ? { blockedReason: host.blockedReason } : {}),
    ...(host.vmState ? { vmState: host.vmState } : {}),
    connectionStatus: host.connectionStatus,
    collapsed,
    ...summary
  }
}
