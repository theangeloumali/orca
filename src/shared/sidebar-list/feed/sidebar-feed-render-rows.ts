import { mayDrawHostSections } from '../hosts/host-filtering'
import { deferHostSectionCollapse, scopeHostSectionCollapse } from '../hosts/host-section-collapse'
import { addHostSectionRows } from '../hosts/host-section-rows'
import type { SidebarFeedPlan, SidebarFeedRows, SidebarFeedView } from './sidebar-feed-rows'

/** The planned rows under `collapsedGroups`, wrapped in host sections. */
export function renderSidebarFeedRows(
  planned: Pick<SidebarFeedPlan, 'plan' | 'orderedHostOptions' | 'hostScoped'>,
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
  const collapsed = new Set(collapsedGroups)
  const sectionsMayDraw = mayDrawHostSections({ ...view, hostOptions: planned.orderedHostOptions })
  const rows = planned.plan.render(
    planned.hostScoped ? deferHostSectionCollapse(collapsed, sectionsMayDraw) : collapsed
  )
  const sectioned = addHostSectionRows({
    rows,
    hostOptions: planned.orderedHostOptions,
    workspaceHostScope: view.workspaceHostScope,
    visibleWorkspaceHostIds: view.visibleWorkspaceHostIds,
    defaultHostId: view.defaultHostId,
    localHostLabel: view.localHostLabel,
    collapsedHostKeys: collapsed,
    forceCollapseHosts,
    preferProjectGrouping: true,
    showHostSections: view.showHostSections,
    getProjectGroupHostIds: planned.plan.getProjectGroupHostIds
  })
  const sectionRows = planned.hostScoped
    ? scopeHostSectionCollapse({ rows: sectioned, plannedRows: rows, collapsedGroups: collapsed })
    : sectioned
  return { rows, sectionRows }
}
