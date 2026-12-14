import type { GroupHeaderRow } from '../../../../../../shared/sidebar-list/row-types'
import { getRootProjectHeaderOccurrenceKey } from '../drag/root-project-header-drop'
import type { SectionHeaderRowContext } from './section-header-row-context'

/** Sibling count of a root project header; a host-qualified entry wins over the unqualified one. */
export function getRootProjectHeaderCount(
  headerDrag: SectionHeaderRowContext['headerDrag'],
  row: GroupHeaderRow,
  rootProjectHeaderKey: string | undefined
): number | undefined {
  if (!rootProjectHeaderKey) {
    return undefined
  }
  const counts = headerDrag.rootProjectHeaderCountByOccurrenceKey
  return (
    counts.get(getRootProjectHeaderOccurrenceKey(rootProjectHeaderKey, row.hostId)) ??
    counts.get(getRootProjectHeaderOccurrenceKey(rootProjectHeaderKey))
  )
}

/** Drag-bucket lookups for a project-group header; undefined when the header is not draggable. */
export function getProjectGroupHeaderDragLookup(
  headerDrag: SectionHeaderRowContext['headerDrag'],
  groupId: string | undefined
): { index: number | undefined; bucketKey: string | undefined } {
  return groupId === undefined
    ? { index: undefined, bucketKey: undefined }
    : {
        index: headerDrag.projectGroupHeaderIndexByGroupId.get(groupId),
        bucketKey: headerDrag.projectGroupHeaderBucketByGroupId.get(groupId)
      }
}

/** The fork's nesting and subtree controls for a project group's header menu. */
export function getProjectGroupMenuNestingProps(ctx: SectionHeaderRowContext) {
  return {
    projectGroups: ctx.projectGroups,
    onCreateSubgroup: ctx.onCreateProjectSubgroup,
    onMoveGroup: ctx.onMoveProjectGroup,
    collapsedGroups: ctx.collapsedGroups,
    onToggleSubtree: ctx.toggleProjectGroupSubtree
  }
}
