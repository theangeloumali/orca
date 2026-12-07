import { shouldDeferProjectGroupCollapse } from '../hosts/host-filtering'
import { deferHostSectionCollapse, scopeHostSectionCollapse } from '../hosts/host-section-collapse'
import { addHostSectionRows } from '../hosts/host-section-rows'
import type { SidebarFeedPlan, SidebarFeedRows, SidebarFeedView } from './sidebar-feed-rows'

/** The planned rows under `collapsedGroups`, wrapped in host sections. */
export function renderSidebarFeedRows(
  planned: Pick<SidebarFeedPlan, 'plan' | 'orderedHostOptions' | 'hostScoped'>,
  view: Pick<
    SidebarFeedView,
    | 'groupBy'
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
  const groupByHost = view.groupBy === 'host'
  const defersProjectGroups = shouldDeferProjectGroupCollapse({
    ...view,
    groupByHost,
    hostOptions: planned.orderedHostOptions
  })
  const rowCollapsed = planned.hostScoped
    ? deferHostSectionCollapse(collapsed, defersProjectGroups)
    : collapsed
  const rows = planned.plan.render(rowCollapsed)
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
    getProjectGroupHostIds: planned.plan.getProjectGroupHostIds,
    groupByHost,
    hostWorkspaceCounts: groupByHost ? planned.plan.hostWorkspaceCounts(rowCollapsed) : undefined
  })
  const sectionRows = planned.hostScoped
    ? scopeHostSectionCollapse({ rows: sectioned, plannedRows: rows, collapsedGroups: collapsed })
    : sectioned
  return { rows, sectionRows }
}
