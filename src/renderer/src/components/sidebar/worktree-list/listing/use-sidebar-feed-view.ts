import { useMemo } from 'react'
import { useAppStore } from '@/store/index'
import { getLocalExecutionHostLabel } from '../../../../../../shared/execution-host/execution-host'
import { getHostDisplayLabelOverrides } from '../../../../../../shared/execution-host/host-setting-overrides'
import type { SidebarFeedView } from '../../../../../../shared/sidebar-list/feed/sidebar-feed-rows'
import { sidebarWorkspaceRowFilters } from '../controls/sidebar-filter-actions'
import type { SidebarListModelArgs } from './sidebar-list-model'

// The window renders its own collapse, so planning never re-runs on a toggle.
const PLANNED_UNCOLLAPSED: ReadonlySet<string> = new Set()

/** The main list's feed view, with the desktop's own Machines layout flag. */
export function useSidebarFeedView(
  args: SidebarListModelArgs,
  workspaceHostOrder: SidebarFeedView['workspaceHostOrder']
): SidebarFeedView {
  const { filterState, sortBy, groupBy, defaultHostId, settings } = args
  const showMachineSections = useAppStore((s) => s.showWorkspaceHostSections)
  return useMemo(
    () => ({
      groupBy,
      sortBy,
      projectOrderBy: args.projectOrderBy,
      collapsedGroups: PLANNED_UNCOLLAPSED,
      filters: sidebarWorkspaceRowFilters(filterState),
      workspaceHostScope: filterState.workspaceHostScope,
      visibleWorkspaceHostIds: filterState.visibleWorkspaceHostIds,
      workspaceStatuses: args.workspaceStatuses,
      pinnedDisplayPolicy: args.pinnedDisplayPolicy,
      defaultHostId,
      hostLabelOverrides: getHostDisplayLabelOverrides(settings),
      localHostLabel: getLocalExecutionHostLabel(),
      showHostSections: showMachineSections,
      workspaceHostOrder
    }),
    [
      groupBy,
      sortBy,
      args.projectOrderBy,
      filterState,
      args.workspaceStatuses,
      args.pinnedDisplayPolicy,
      defaultHostId,
      settings,
      showMachineSections,
      workspaceHostOrder
    ]
  )
}
