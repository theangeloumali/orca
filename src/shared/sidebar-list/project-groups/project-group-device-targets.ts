import {
  canonicalExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId,
  type ExecutionHostId
} from '../../execution-host/execution-host'
import { getProjectGroupExecutionHostIdForRows } from '../hosts/host-filtering'
import { groupByExecutionHost } from '../hosts/device-sections'
import { getProjectGroupMoveTree, type ProjectGroupMoveTarget } from './project-group-move-tree'
import type { ProjectGroup } from '../../project/groups/project-group-types'

type DeviceTargetGroup = Pick<
  ProjectGroup,
  'id' | 'name' | 'parentGroupId' | 'tabOrder' | 'connectionId' | 'executionHostId'
>

export type ProjectGroupDeviceTargets = {
  hostId: ExecutionHostId
  available: boolean
  groupChoices: ProjectGroupMoveTarget[]
}

export function sharesProjectGroupCatalog(
  hostId: ExecutionHostId,
  otherHostId: ExecutionHostId
): boolean {
  const isRuntime = (id: ExecutionHostId) => parseExecutionHostId(id)?.kind === 'runtime'
  return isRuntime(hostId) || isRuntime(otherHostId)
    ? canonicalExecutionHostId(hostId) === canonicalExecutionHostId(otherHostId)
    : true
}

export function getProjectGroupTargetsByDevice(args: {
  groups: readonly DeviceTargetGroup[]
  hostOrder: readonly ExecutionHostId[]
  ownerHostId: ExecutionHostId
}): ProjectGroupDeviceTargets[] {
  return groupByExecutionHost({
    items: args.groups,
    getHostId: (group) => getProjectGroupExecutionHostIdForRows(group, LOCAL_EXECUTION_HOST_ID),
    hostOrder: args.hostOrder,
    anchorHostId: args.ownerHostId
  }).map((section) => ({
    hostId: section.hostId,
    available: sharesProjectGroupCatalog(section.hostId, args.ownerHostId),
    groupChoices: getProjectGroupMoveTree(section.items, '')
  }))
}
