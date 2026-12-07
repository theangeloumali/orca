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
import { countWorkspaceRows } from './host-section-workspace-count'
import { getFallbackHost } from './host-section-fallback-host'
import { addMachineSectionRows } from './host-section-machine-rows'
import { buildHostHeaderRow, getRowHostId } from './host-section-row-owner'
import {
  localizeProjectHeaderToShownHosts,
  localizeRowsToHost
} from './project-header-localization'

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
  /** Group by Host: rows planned flat; the Hosts filter alone never draws host sections. */
  groupByHost?: boolean
  /** Each host's workspace count from the plan, which builds no rows for a collapsed host. */
  hostWorkspaceCounts?: ReadonlyMap<ExecutionHostId, number>
  /** true: an explicit Hosts filter keeps its operational host headers; omitted: it never draws sections. */
  preferProjectGrouping?: boolean
  /** The "Machines" layout: one section per host around the project grouping. */
  showHostSections?: boolean
  /** Places a project group with no rows of its own in its projects' host sections. */
  getProjectGroupHostIds?: (groupId: string) => readonly ExecutionHostId[]
}

export function addHostSectionRows(args: AddHostSectionRowsArgs): HostSectionRow[] {
  if (args.groupByHost) {
    return addGroupByHostRows(args)
  }
  const visibleHostIds = getVisibleSidebarHostIds(
    args.visibleWorkspaceHostIds,
    args.workspaceHostScope
  )
  const unfiltered =
    !args.visibleWorkspaceHostIds && args.workspaceHostScope === ALL_EXECUTION_HOSTS_SCOPE
  const projectsPrimary =
    args.preferProjectGrouping === undefined || (args.preferProjectGrouping && unfiltered)
  if (!args.showHostSections && projectsPrimary) {
    if (!visibleHostIds) {
      return [...args.rows]
    }
    if (visibleHostIds.length === 1) {
      return localizeRowsToHost(args.rows, visibleHostIds[0])
    }
    return args.rows.map((row) =>
      row.type === 'header' && row.hostRepos
        ? localizeProjectHeaderToShownHosts(row, visibleHostIds, args.defaultHostId)
        : row
    )
  }
  if (visibleHostIds && visibleHostIds.length <= 1) {
    return localizeRowsToHost(args.rows, visibleHostIds[0])
  }
  if (args.hostOptions.length <= 1) {
    return localizeRowsToHost(args.rows, args.hostOptions[0]?.id)
  }
  return addMachineSectionRows(args, visibleHostIds)
}

function addGroupByHostRows(args: AddHostSectionRowsArgs): HostSectionRow[] {
  const hostOptionsById = new Map(args.hostOptions.map((host) => [host.id, host]))
  const rowsByHostId = new Map<ExecutionHostId, Row[]>()
  const globalRows: Row[] = []
  // A nested child stays in its lineage root's section, even when it runs on another machine.
  let lineageRootHostId: ExecutionHostId | null = null
  for (const row of args.rows) {
    // The host header replaces the flat plan's Pinned/All lane headers.
    if (row.type === 'header') {
      continue
    }
    const ownHostId = getRowHostId(row, args.defaultHostId)
    if ((row.type === 'item' || row.type === 'folder-workspace') && row.depth === 0) {
      lineageRootHostId = ownHostId
    }
    const rowHostId =
      row.type === 'item' && row.depth > 0 && lineageRootHostId ? lineageRootHostId : ownHostId
    if (!rowHostId) {
      globalRows.push(row)
      continue
    }
    const hostRows = rowsByHostId.get(rowHostId) ?? []
    hostRows.push(row)
    rowsByHostId.set(rowHostId, hostRows)
  }

  const counts = args.hostWorkspaceCounts
  const hasSection = (hostId: ExecutionHostId) =>
    rowsByHostId.has(hostId) || (counts?.get(hostId) ?? 0) > 0
  const hostOrder: ExecutionHostId[] = []
  for (const host of args.hostOptions) {
    if (hasSection(host.id)) {
      hostOrder.push(host.id)
    }
  }
  for (const hostId of new Set([...rowsByHostId.keys(), ...(counts?.keys() ?? [])])) {
    if (!hostOptionsById.has(hostId) && hasSection(hostId)) {
      hostOrder.push(hostId)
    }
  }

  const result: HostSectionRow[] = [...globalRows]
  for (const hostId of hostOrder) {
    const hostRows = rowsByHostId.get(hostId) ?? []
    const host = hostOptionsById.get(hostId) ?? getFallbackHost(hostId, args.localHostLabel)
    const collapsed =
      args.forceCollapseHosts || (args.collapsedHostKeys?.has(`host:${host.id}`) ?? false)
    result.push(
      buildHostHeaderRow(
        host,
        args.defaultHostId,
        collapsed,
        counts?.get(hostId) ?? countWorkspaceRows(hostRows)
      )
    )
    if (!collapsed) {
      result.push(
        ...hostRows.map((row): Row =>
          // The enclosing host header already names the owner, unless a nested child runs elsewhere.
          'hostContextLabel' in row &&
          row.hostContextLabel &&
          getRowHostId(row, args.defaultHostId) === hostId
            ? { ...row, hostContextLabel: undefined }
            : row
        )
      )
    }
  }

  return result
}
