import type { SectionHeaderRowContext } from './section-header-row-context'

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
