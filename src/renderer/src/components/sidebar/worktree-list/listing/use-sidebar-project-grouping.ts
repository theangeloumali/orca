import { useMemo } from 'react'
import { useAppStore } from '@/store'
import { useProjectHostSetupProjection } from '@/store/projects/use-project-host-setup-projection'
import { getProjectGroupingSettings } from '../../../../../../shared/project/grouping/project-grouping-settings'
import type { ProjectGroupingModel } from '../../../../../../shared/sidebar-list/sections/project-section-grouping'
import { getSidebarProjectGrouping } from './sidebar-project-grouping'

/** The grouping the sidebar renders, stable while its inputs are. */
export function useSidebarProjectGrouping(
  settings: Parameters<typeof getProjectGroupingSettings>[0]
): ProjectGroupingModel {
  const projection = useProjectHostSetupProjection()
  const showMachineSections = useAppStore((s) => s.showWorkspaceHostSections)
  const groupingSettings = getProjectGroupingSettings(settings)
  return useMemo(
    () => getSidebarProjectGrouping(projection, showMachineSections, groupingSettings),
    [projection, showMachineSections, groupingSettings]
  )
}
