import React, { Suspense } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { isMainWindow } from '@/lib/workspace/ownership/window-ownership-client'
import { useUserManagedRepos } from '@/store/repos/user-managed-repos'
import { isRepoHidden } from '../../../../../shared/project/catalog/hidden-projects'
import { isIdleProject } from '#shared/project/catalog/idle-projects'
import { useNow } from '@/lib/window-activity/use-now'

const HiddenProjectsSectionSurface = lazy(() => import('./HiddenProjectsSectionSurface'))

/** Archive under the workspace list: one folded section per machine, plus the idle-projects offer. */
const HiddenProjectsSection = React.memo(function HiddenProjectsSection() {
  const now = useNow(60_000)
  // Activity never predates addedAt, so a project added under the threshold ago cannot be idle.
  const mayShow = useUserManagedRepos().some(
    (repo) => isRepoHidden(repo) || isIdleProject(repo.addedAt, now)
  )
  if (!mayShow || !isMainWindow()) {
    return null
  }
  return (
    <Suspense fallback={null}>
      <HiddenProjectsSectionSurface />
    </Suspense>
  )
})

export default HiddenProjectsSection
