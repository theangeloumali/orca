import { getRepoExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { GroupHeaderRow } from '../../../../../../shared/sidebar-list/row-types'

/** The folder-backed group a project-group header stands for, if its path is known. */
export function getFolderBackedProjectGroup(row: GroupHeaderRow) {
  const group = row.projectGroup
  return !row.repo && group && 'parentPath' in group && group.parentPath ? group : null
}

// Rename/delete must route to the host that owns the row, not whichever host has focus.
export function getProjectGroupHostId(row: GroupHeaderRow) {
  return row.projectGroup && 'createdFrom' in row.projectGroup
    ? getRepoExecutionHostId(row.projectGroup)
    : undefined
}
