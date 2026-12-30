import { mayDrawHostSections } from '../hosts/host-filtering'
import { deferHostSectionCollapse, scopeHostSectionCollapse } from '../hosts/host-section-collapse'
import { addHostSectionRows } from '../hosts/host-section-rows'
import {
  filterCollapsedGroupsForProjectWindow,
  filterRowsForProjectWindow
} from '../project-window-scope'
import type { SidebarFeedPlan, SidebarFeedView } from './plan-sidebar-feed-rows'
import type { SidebarFeedRows } from './sidebar-feed-rows'

/** The planned rows under `collapsedGroups`, wrapped in host sections. */
export function renderSidebarFeedRows(
  planned: Pick<
    SidebarFeedPlan,
    'plan' | 'workspaceHostOrder' | 'orderedHostOptions' | 'hostScoped' | 'projectWindowScope'
  >,
  view: Pick<
    SidebarFeedView,
    | 'workspaceHostScope'
    | 'visibleWorkspaceHostIds'
    | 'defaultHostId'
    | 'localHostLabel'
    | 'showHostSections'
  >,
  collapsedGroups: ReadonlySet<string>,
  forceCollapseHosts = false
): Pick<SidebarFeedRows, 'rows' | 'sectionRows'> {
  if (planned.projectWindowScope) {
    const collapsed = filterCollapsedGroupsForProjectWindow(
      collapsedGroups,
      planned.projectWindowScope
    )
    const rows = filterRowsForProjectWindow(
      planned.plan.render(collapsed),
      planned.projectWindowScope
    )
    return { rows, sectionRows: rows }
  }
  const collapsed = new Set(collapsedGroups)
  const sectionsMayDraw = mayDrawHostSections({ ...view, hostOptions: planned.orderedHostOptions })
  const rows = planned.plan.render(
    planned.hostScoped ? deferHostSectionCollapse(collapsed, sectionsMayDraw) : collapsed
  )
  const sectioned = addHostSectionRows({
    rows,
    hostOptions: planned.orderedHostOptions,
    workspaceHostOrder: planned.workspaceHostOrder,
    workspaceHostScope: view.workspaceHostScope,
    visibleWorkspaceHostIds: view.visibleWorkspaceHostIds,
    defaultHostId: view.defaultHostId,
    localHostLabel: view.localHostLabel,
    collapsedHostKeys: collapsed,
    forceCollapseHosts,
    preferProjectGrouping: true,
    showHostSections: view.showHostSections,
    getProjectGroupHostIds: planned.plan.getProjectGroupHostIds,
    hostIdOf: planned.plan.occurrencePlan.hostIdOf,
    getProjectIconRepo: planned.plan.getProjectIconRepo
  })
  const sectionRows = planned.hostScoped
    ? scopeHostSectionCollapse({
        rows: sectioned,
        plannedRows: rows,
        collapsedGroups: collapsed,
        defaultHostId: view.defaultHostId
      })
    : sectioned
  return { rows, sectionRows }
}
