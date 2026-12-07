import React, { Suspense } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useUserManagedRepos } from '@/store/repos/user-managed-repos'
import { isRepoHidden } from '../../../../../shared/project/catalog/hidden-projects'
import { isIdleProject } from '../../../../../shared/project/catalog/idle-projects'

const HiddenProjectsSectionSurface = lazy(() => import('./HiddenProjectsSectionSurface'))

/** Archive under the workspace list: one folded section per machine, plus the idle-projects offer. */
const HiddenProjectsSection = React.memo(function HiddenProjectsSection() {
  // Activity never predates addedAt, so a project added under the threshold ago cannot be idle.
  const mayShow = useUserManagedRepos().some(
    (repo) => isRepoHidden(repo) || isIdleProject(repo.addedAt, Date.now())
  )
  if (!mayShow) {
    return null
  }
  return (
    <Suspense fallback={null}>
      <HiddenProjectsSectionSurface />
    </Suspense>
  )
})

export default HiddenProjectsSection
