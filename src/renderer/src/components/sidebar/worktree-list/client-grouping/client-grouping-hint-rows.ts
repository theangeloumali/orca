import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import { isThreadHomeRequestOrGroup } from '#shared/folder-workspaces/thread-home'
import { PINNED_GROUP_KEY } from '#shared/sidebar-list/sections/group-keys'
import type {
  ClientGroupingHintRow,
  HostSectionRow
} from '#shared/sidebar-list/hosts/host-section-rows'
import { isPinnedWorktreeRow, isWorkspaceItemRow } from '../listing/renderable-rows'
export { getClientGroupingHintRows } from '#shared/sidebar-list/project-groups/client-grouping-hints'

function isThreadWithoutProject(row: HostSectionRow): boolean {
  return row.type === 'folder-workspace' && isThreadHomeRequestOrGroup(row.projectGroup.id)
}

function getFlatListHintIndex(rows: readonly HostSectionRow[]): number {
  const pinnedIndex = rows.findIndex((row) => row.type === 'header' && row.key === PINNED_GROUP_KEY)
  if (pinnedIndex === -1) {
    const firstProjectIndex = rows.findIndex((row) => !isThreadWithoutProject(row))
    return firstProjectIndex === -1 ? rows.length : firstProjectIndex
  }
  const end = rows.findIndex(
    (row, index) => index > pinnedIndex && !(isWorkspaceItemRow(row) && isPinnedWorktreeRow(row))
  )
  return end === -1 ? rows.length : end
}

/** Puts each hint in its own row under its open machine header, so the virtualizer sizes it. */
export function insertClientGroupingHintRows(
  rows: HostSectionRow[],
  hints: ReadonlyMap<ExecutionHostId, ClientGroupingHintRow>
): HostSectionRow[] {
  if (hints.size === 0) {
    return rows
  }
  // A flat list has no machine headers, so this computer's hint leads the projects instead.
  if (!rows.some((row) => row.type === 'host-header')) {
    const hint = hints.get(LOCAL_EXECUTION_HOST_ID)
    if (!hint) {
      return rows
    }
    const index = getFlatListHintIndex(rows)
    return [...rows.slice(0, index), hint, ...rows.slice(index)]
  }
  const placed: HostSectionRow[] = []
  let waitingHint: ClientGroupingHintRow | undefined
  for (const row of rows) {
    if (waitingHint && !isThreadWithoutProject(row)) {
      placed.push(waitingHint)
      waitingHint = undefined
    }
    placed.push(row)
    if (row.type === 'host-header' && !row.collapsed) {
      waitingHint = hints.get(row.hostId)
    }
  }
  return waitingHint ? [...placed, waitingHint] : placed
}
