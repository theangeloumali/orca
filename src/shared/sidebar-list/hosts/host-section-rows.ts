import { ALL_EXECUTION_HOSTS_SCOPE } from '../../execution-host/execution-host'
import type {
  ExecutionHostId,
  ExecutionHostKind,
  ExecutionHostScope
} from '../../execution-host/execution-host'
import type {
  ExecutionHostHealth,
  ExecutionHostVmState
} from '../../execution-host/execution-host-health'
import type { RuntimeCompatVerdict } from '../../remote-runtime/protocol/protocol-compat'
import type { RuntimeHostBlockedReason } from '../../remote-runtime/host-status/runtime-host-status'
import type { SshConnectionStatus } from '../../remote-runtime/ssh/ssh-types'
import type { Row } from '../row-types'
import type { ClientGroupingHintRow } from './client-grouping-hint-row'
import { getVisibleSidebarHostIds } from './host-filtering'
import { addMachineSectionRows } from './host-section-machine-rows'
import { localizeRowsToHost } from './project-header-localization'

export type HostHeaderRow = {
  type: 'host-header'
  key: string
  hostId: ExecutionHostId
  kind: ExecutionHostKind
  label: string
  isDefaultLocalLabel?: boolean
  detail: string
  health: ExecutionHostHealth
  // Keep skew direction to deep-link the appropriate client/server update guidance.
  compatibility?: RuntimeCompatVerdict
  // Why: a revoked pairing needs "Re-pair", not the update guidance a version block gets.
  blockedReason?: RuntimeHostBlockedReason
  // A VM-backed host's lifecycle explains suspended/waking/resume-failed without a transport fault.
  vmState?: ExecutionHostVmState
  connectionStatus?: SshConnectionStatus
  collapsed: boolean
  count: number
  /** Owner of workspaces with no host stamp; the header's agent counts include them on this host. */
  defaultHostId: ExecutionHostId
}

export type { ClientGroupingHintRow }
export type HostSectionRow = Row | HostHeaderRow | ClientGroupingHintRow

export type HostSectionOption = {
  id: ExecutionHostId
  kind: ExecutionHostKind
  label: string
  isDefaultLocalLabel?: boolean
  detail: string
  health: ExecutionHostHealth
  compatibility?: RuntimeCompatVerdict
  blockedReason?: RuntimeHostBlockedReason
  vmState?: ExecutionHostVmState
  connectionStatus?: SshConnectionStatus
}

export type AddHostSectionRowsArgs = {
  rows: readonly Row[]
  hostOptions: readonly HostSectionOption[]
  workspaceHostScope: ExecutionHostScope
  visibleWorkspaceHostIds?: readonly ExecutionHostId[] | null
  defaultHostId: ExecutionHostId
  /** The listed host's own name for itself; a phone reader must not derive it from its own platform. */
  localHostLabel: string
  // Reuse persisted host:<hostId> collapsed-group keys across restarts.
  collapsedHostKeys?: ReadonlySet<string>
  forceCollapseHosts?: boolean
  // Projects remain primary in the default view; explicit host filters retain operational host headers.
  preferProjectGrouping?: boolean
  /** The "Machines" layout: one section per host around the project grouping. */
  showHostSections?: boolean
  /** Places a project group with no rows of its own in its projects' host sections. */
  getProjectGroupHostIds?: (groupId: string) => readonly ExecutionHostId[]
}

export function addHostSectionRows(args: AddHostSectionRowsArgs): HostSectionRow[] {
  const visibleHostIds = getVisibleSidebarHostIds(
    args.visibleWorkspaceHostIds,
    args.workspaceHostScope
  )
  if (
    args.preferProjectGrouping &&
    !args.showHostSections &&
    args.workspaceHostScope === ALL_EXECUTION_HOSTS_SCOPE &&
    !args.visibleWorkspaceHostIds
  ) {
    return [...args.rows]
  }
  if (visibleHostIds && visibleHostIds.length <= 1) {
    return localizeRowsToHost(args.rows, visibleHostIds[0])
  }
  if (args.hostOptions.length <= 1) {
    return localizeRowsToHost(args.rows, args.hostOptions[0]?.id)
  }
  return addMachineSectionRows(args, visibleHostIds)
}
