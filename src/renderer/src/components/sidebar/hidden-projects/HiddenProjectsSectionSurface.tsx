import React, { useMemo } from 'react'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'
import { useShallow } from '@/store/shallow'
import { appStoreActions } from '@/store/actions'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { useNow } from '@/lib/window-activity/use-now'
import { useUserManagedRepos } from '@/store/repos/user-managed-repos'
import {
  EXECUTION_HOST_LABEL_FIELDS,
  selectExecutionHostDisplayLabel
} from '@/runtime/hosts/display/execution-host-display-label'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import {
  createLastActiveAtSelector,
  getRepoRowIdentitiesKey,
  groupArchivedRepos,
  IDLE_AGE_TICK_MS,
  isIdleHintDismissed,
  selectIdleListedRepos
} from './archive-model'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { getRepoDisplayLabelsByPath } from '../../../../../shared/repository/appearance/repo-display-labels'
import { ArchiveGroupSection } from './ArchiveGroupSection'
import { IdleProjectsHint } from './IdleProjectsHint'

const HiddenProjectsSectionSurface = React.memo(function HiddenProjectsSectionSurface() {
  // Own language subscription: this memo boundary would otherwise keep the boot language.
  useUiLanguageRevision()
  const repos = useUserManagedRepos()
  const now = useNow(IDLE_AGE_TICK_MS)
  const selectLastActiveAt = useMemo(() => createLastActiveAtSelector(), [])
  // Derived per-row timestamps, so workspace churn re-renders only when an answer changes.
  const lastActiveAtByRow = useAppStoreFields(
    ['worktreesByRepo', 'lastVisitedAtByWorktreeId'],
    useShallow((state) =>
      selectLastActiveAt(
        repos,
        {
          workspacesByRepoId: selectWorktreesByRepo(state),
          visits: state.lastVisitedAtByWorktreeId
        },
        now
      )
    )
  )
  const dismissedIdleKey = useAppStoreKey('dismissedIdleProjectsKey')
  const dismissIdleProjects = appStoreActions.dismissIdleProjects
  const repoLabels = useMemo(() => getRepoDisplayLabelsByPath(repos), [repos])
  const archiveGroups = useMemo(() => groupArchivedRepos(repos), [repos])
  const idleListed = useMemo(
    () => selectIdleListedRepos(repos, lastActiveAtByRow, now),
    [repos, lastActiveAtByRow, now]
  )
  const idleKey = getRepoRowIdentitiesKey(idleListed)
  const idleRepos = isIdleHintDismissed(idleKey, dismissedIdleKey) ? [] : idleListed
  // Name machines only when one is not this computer; a local-only Archive needs no machine name.
  const machineLabels = useAppStoreFields(
    EXECUTION_HOST_LABEL_FIELDS,
    useShallow((state) =>
      archiveGroups.some((group) => group.hostId !== LOCAL_EXECUTION_HOST_ID)
        ? archiveGroups.map((group) => selectExecutionHostDisplayLabel(state, group.hostId))
        : null
    )
  )
  if (archiveGroups.length === 0 && idleRepos.length === 0) {
    return null
  }

  return (
    <section data-testid="hidden-projects" className="my-0.5 mr-1 shrink-0">
      {idleRepos.length > 0 ? (
        <IdleProjectsHint idleRepos={idleRepos} onDismiss={() => dismissIdleProjects(idleKey)} />
      ) : null}
      {archiveGroups.map((group, index) => (
        <ArchiveGroupSection
          key={group.hostId}
          repos={group.repos}
          repoLabels={repoLabels}
          machineLabel={machineLabels?.[index] ?? null}
          lastActiveAtByRow={lastActiveAtByRow}
        />
      ))}
    </section>
  )
})

export default HiddenProjectsSectionSurface
