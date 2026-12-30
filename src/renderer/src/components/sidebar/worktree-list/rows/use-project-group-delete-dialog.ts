import { useCallback, useMemo, useState } from 'react'
import { appStoreActions } from '@/store/actions'
import { toast } from 'sonner'
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { projectRemovalTargets } from '../../workspace-actions/deletion/removal-unsaved-files'
import { confirmUnsavedDiscard } from '@/store/slices/worktrees/teardown/removed-workspace-unsaved-files'
import { translate } from '@/i18n/i18n'
import { projectRemovalMayDestroyRecipeVm } from '@/store/repos/recipe-vm-project-removal'
import { selectProjectGroupRemovalTargets } from '@/store/project-groups/project-group-removal-targets'
import type { ProjectGroup } from '#shared/project/groups/project-group-types'
import type { Repo } from '#shared/repository/repo-types'
import { getRepoExecutionHostId, type ExecutionHostId } from '#shared/execution-host/execution-host'
import { runWithFinally } from '@/lib/run-with-finally'

export type ProjectGroupDeleteDialogState = {
  groupId: string
  groupName: string
  removeContainedProjects: boolean
  hostId?: ExecutionHostId
}

function reportProjectGroupDeleteFailures(result: {
  status: string
  failedProjectRemovals: readonly unknown[]
  requestedProjectIds: readonly unknown[]
}): void {
  // Why: a missing group is already the desired end state, so only a real delete failure warrants a toast.
  if (result.status === 'group-delete-failed') {
    toast.error(
      translate('auto.components.sidebar.WorktreeList.groupDeleteFailed', 'Failed to delete group'),
      {
        description: translate(
          'auto.components.sidebar.WorktreeList.groupDeleteFailedDesc',
          'Something went wrong while deleting the group. No projects were removed.'
        )
      }
    )
    return
  }
  if (result.status === 'deleted-group' && result.failedProjectRemovals.length > 0) {
    const requestedCount = result.requestedProjectIds.length
    toast.error(
      translate(
        'auto.components.sidebar.WorktreeList.b667b59632',
        'Some projects could not be removed from Orca'
      ),
      {
        description: translate(
          'auto.components.sidebar.WorktreeList.groupProjectsRemained',
          '{{remaining}} of {{count}} contained projects remained after deleting the group.',
          {
            remaining: result.failedProjectRemovals.length,
            count: requestedCount,
            defaultValue_one:
              '{{remaining}} of {{count}} contained project remained after deleting the group.'
          }
        )
      }
    )
  }
}

export function useProjectGroupDeleteDialog(args: {
  repos: readonly Repo[]
  repoMap: Map<string, Repo>
  projectGroups: readonly ProjectGroup[]
}) {
  const { repos, repoMap, projectGroups } = args
  const deleteProjectGroupWithContainedProjects =
    appStoreActions.deleteProjectGroupWithContainedProjects
  const [deleteDialog, setDeleteDialog] = useState<ProjectGroupDeleteDialogState | null>(null)

  const deleteTargets = useMemo(() => {
    if (!deleteDialog) {
      return null
    }
    return selectProjectGroupRemovalTargets(
      projectGroups,
      repos,
      deleteDialog.groupId,
      deleteDialog.hostId
    )
  }, [deleteDialog, projectGroups, repos])
  const deleteProjectCount = deleteTargets?.projectIds.length ?? 0
  const deleteProjectNames = useMemo(
    () =>
      (deleteTargets?.projectIds ?? []).map(
        (projectId) => repoMap.get(projectId)?.displayName ?? projectId
      ),
    [deleteTargets, repoMap]
  )
  const removeContainedProjects =
    deleteProjectCount > 0 && deleteDialog?.removeContainedProjects === true
  const worktreesByRepo = useAppStoreKey('worktreesByRepo')
  const detectedWorktreesByRepo = useAppStoreKey('detectedWorktreesByRepo')
  const runtimeEnvironments = useAppStoreKey('runtimeEnvironments')
  const deleteTouchesRecipeVm = useMemo(() => {
    const members = new Set(deleteTargets?.projects.map(({ id, hostId }) => `${hostId} ${id}`))
    return (
      members.size > 0 &&
      repos.some((repo) => {
        const hostId = getRepoExecutionHostId(repo)
        return (
          members.has(`${hostId} ${repo.id}`) &&
          projectRemovalMayDestroyRecipeVm({ runtimeEnvironments, worktreesByRepo }, repo, hostId)
        )
      })
    )
  }, [deleteTargets, repos, runtimeEnvironments, worktreesByRepo])
  const deleteUnsavedTargets = useMemo(
    () =>
      removeContainedProjects && deleteTargets
        ? projectRemovalTargets(
            { repos, worktreesByRepo, detectedWorktreesByRepo },
            deleteTargets.projects.map((project) => ({
              repoId: project.id,
              hostId: project.hostId
            }))
          )
        : [],
    [deleteTargets, detectedWorktreesByRepo, removeContainedProjects, repos, worktreesByRepo]
  )

  const handleDeleteProjectGroup = useCallback(
    (groupId: string, groupName: string, hostId?: ExecutionHostId) => {
      setDeleteDialog({ groupId, groupName, removeContainedProjects: false, hostId })
    },
    []
  )

  const handleConfirmDeleteProjectGroup = useCallback(async () => {
    if (!deleteDialog) {
      return
    }
    const confirmedDiscards = confirmUnsavedDiscard(useAppStore.getState, deleteUnsavedTargets)
    await runWithFinally(
      async () => {
        reportProjectGroupDeleteFailures(
          await deleteProjectGroupWithContainedProjects(deleteDialog.groupId, {
            removeContainedProjects,
            hostId: deleteDialog.hostId,
            confirmedDiscards
          })
        )
      },
      // Why: deleting contained projects can unmount this dialog before its close handler runs, so the parent owns cleanup.
      () => setDeleteDialog(null)
    )
  }, [
    deleteProjectGroupWithContainedProjects,
    removeContainedProjects,
    deleteDialog,
    deleteUnsavedTargets
  ])

  return {
    deleteDialog,
    setDeleteDialog,
    deleteProjectCount,
    deleteProjectNames,
    deleteTouchesRecipeVm,
    removeContainedProjects,
    deleteUnsavedTargets,
    handleDeleteProjectGroup,
    handleConfirmDeleteProjectGroup
  }
}
