import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useProjectHostSetupProjection } from '@/store/projects/use-project-host-setup-projection'
import { getProjectGroupingSettings } from '#shared/project/grouping/project-grouping-settings'
import type { ProjectGroupingModel } from '#shared/sidebar-list/sections/project-section-grouping'
import { getSidebarProjectGrouping } from '@/lib/workspace/sidebar-visibility/sidebar-project-grouping'

/** The grouping the sidebar renders, stable while its inputs are. */
export function useSidebarProjectGrouping(
  settings: Parameters<typeof getProjectGroupingSettings>[0]
): ProjectGroupingModel {
  const projection = useProjectHostSetupProjection()
  const showMachineSections = useAppStoreKey('showWorkspaceHostSections')
  const groupingSettings = getProjectGroupingSettings(settings)
  return useMemo(
    () => getSidebarProjectGrouping(projection, showMachineSections, groupingSettings),
    [projection, showMachineSections, groupingSettings]
  )
}
