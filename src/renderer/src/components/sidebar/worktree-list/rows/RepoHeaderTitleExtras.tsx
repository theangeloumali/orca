import React, { useMemo } from 'react'
import type { GroupHeaderRow } from '#shared/sidebar-list/row-types'
import { RepoScanUnavailableIndicator } from './RepoScanUnavailableIndicator'
import { ProjectActivityMarks } from './ProjectActivityMarks'
import { getHeaderWorkspaceScope } from './use-project-activity'

export function RepoHeaderTitleExtras({
  row,
  activityId,
  collapsed
}: {
  row: GroupHeaderRow
  activityId: string
  collapsed: boolean
}): React.JSX.Element {
  const { hostId, hostWorktreeIds, worktreeIds } = row
  const scope = useMemo(
    () => getHeaderWorkspaceScope({ hostId, hostWorktreeIds, worktreeIds }),
    [hostId, hostWorktreeIds, worktreeIds]
  )
  return (
    <>
      {row.repo ? <RepoScanUnavailableIndicator repo={row.repo} headerHostId={row.hostId} /> : null}
      <ProjectActivityMarks id={activityId} scope={scope} still={!collapsed} />
    </>
  )
}
