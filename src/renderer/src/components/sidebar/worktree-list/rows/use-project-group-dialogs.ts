import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/store'
import { translate } from '@/i18n/i18n'
import type { ProjectGroup } from '../../../../../../shared/project/groups/project-group-types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import {
  LOCAL_EXECUTION_HOST_ID,
  getRepoExecutionHostId,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import { failProjectGroupCreate } from './project-group-create-failure'
import { refreshFolderProjectGroup } from './project-group-folder-refresh'
import { createGroupFromRepos } from './project-group-batch'
import { runWithFinally } from '@/lib/run-with-finally'
import { useProjectGroupDeleteDialog } from './use-project-group-delete-dialog'
import { appStoreActions } from '@/store/actions'

export type { ProjectGroupDeleteDialogState } from './use-project-group-delete-dialog'

export type ProjectGroupNameDialogState =
  | { type: 'create-from-repo'; repo: Repo }
  | { type: 'create-from-repos'; repos: readonly Repo[] }
  | {
      type: 'create-subgroup'
      parentGroupId: string
      parentName: string
      hostId?: ExecutionHostId
    }
  // hostId is the group row's owner host, so the mutation is not routed to whichever host has focus.
  | {
      type: 'rename'
      groupId: string
      currentName: string
      hostId?: ExecutionHostId
    }

export type ProjectGroupDialogs = ReturnType<typeof useProjectGroupDialogs>
export function useProjectGroupDialogs(args: {
  repos: readonly Repo[]
  repoMap: Map<string, Repo>
  projectGroups: readonly ProjectGroup[]
}) {
  const moveProjectToGroup = appStoreActions.moveProjectToGroup
  const createProjectGroup = appStoreActions.createProjectGroup
  const updateProjectGroup = appStoreActions.updateProjectGroup
  const refreshingGroupIds = useRef(new Set<string>())
  const [nameDialog, setNameDialog] = useState<ProjectGroupNameDialogState | null>(null)
  const deleteDialogState = useProjectGroupDeleteDialog(args)

  const handleCreateGroupFromRepo = useCallback((repo: Repo) => {
    setNameDialog({ type: 'create-from-repo', repo })
  }, [])

  const handleMoveProjectToGroup = useCallback(
    (repo: Repo, groupId: string) => {
      if (repo.projectGroupId === groupId) {
        return
      }
      void moveProjectToGroup(repo, groupId)
    },
    [moveProjectToGroup]
  )

  const handleRemoveProjectFromGroup = useCallback(
    (repo: Repo) => {
      void moveProjectToGroup(repo, null)
    },
    [moveProjectToGroup]
  )

  const handleRefreshProjectGroup = useCallback(
    async (group: ProjectGroup): Promise<void> => {
      if (refreshingGroupIds.current.has(group.id)) {
        return
      }
      refreshingGroupIds.current.add(group.id)
      // Why: scans of large folders can take seconds; show progress so repeat clicks aren't silently ignored.
      const loadingToastId = toast.loading(
        translate(
          'auto.components.sidebar.WorktreeList.projectGroupRefreshing',
          'Refreshing {{group}}…',
          { group: group.name }
        )
      )
      await runWithFinally(
        async () => {
          try {
            await refreshFolderProjectGroup(group, {
              getRepos: () => useAppStore.getState().repos,
              getProjectGroups: () => useAppStore.getState().projectGroups,
              scanNestedRepos: useAppStore.getState().scanNestedRepos,
              importNestedRepos: useAppStore.getState().importNestedRepos,
              moveProjectToGroup
            })
          } catch (error) {
            console.error('Failed to refresh project group:', error)
            toast.error(
              translate(
                'auto.components.sidebar.WorktreeList.projectGroupRefreshScanFailed',
                'Could not scan this project group'
              ),
              { description: error instanceof Error ? error.message : String(error) }
            )
          }
        },
        () => {
          toast.dismiss(loadingToastId)
          refreshingGroupIds.current.delete(group.id)
        }
      )
    },
    [moveProjectToGroup]
  )

  const handleRenameProjectGroup = useCallback(
    (groupId: string, currentName: string, hostId?: ExecutionHostId) => {
      setNameDialog({ type: 'rename', groupId, currentName, hostId })
    },
    []
  )

  const handleSubmitProjectGroupName = useCallback(
    async (name: string) => {
      if (!nameDialog) {
        return
      }
      if (nameDialog.type === 'create-subgroup') {
        // A subgroup lives on its parent's computer, so route to the parent's owner host.
        const created = await createProjectGroup(
          name,
          nameDialog.hostId ?? LOCAL_EXECUTION_HOST_ID,
          {
            parentGroupId: nameDialog.parentGroupId
          }
        )
        if (!created) {
          toast.error(
            translate(
              'auto.components.sidebar.WorktreeList.subgroupCreateFailed',
              'Could not create subgroup'
            )
          )
        }
        return
      }
      if (nameDialog.type === 'create-from-repos') {
        await createGroupFromRepos(name, nameDialog.repos, {
          createProjectGroup,
          moveProjectToGroup
        })
        return
      }
      if (nameDialog.type === 'create-from-repo') {
        const group = await createProjectGroup(name, getRepoExecutionHostId(nameDialog.repo))
        if (!group) {
          failProjectGroupCreate()
        }
        await moveProjectToGroup(nameDialog.repo, group.id)
        return
      }
      const renamed = await updateProjectGroup(
        nameDialog.groupId,
        { name },
        { hostId: nameDialog.hostId }
      )
      if (!renamed) {
        toast.error(
          translate(
            'auto.components.sidebar.WorktreeList.groupRenameFailed',
            'Failed to rename group'
          ),
          {
            description: translate(
              'auto.components.sidebar.WorktreeList.groupRenameFailedDesc',
              // Why: a falsy result also covers RPC timeout/disconnect, so the copy must not assert the host refused.
              "Orca could not confirm the new name with the group's host. Recheck the group after reconnecting."
            )
          }
        )
      }
    },
    [createProjectGroup, moveProjectToGroup, nameDialog, updateProjectGroup]
  )

  return {
    nameDialog,
    setNameDialog,
    ...deleteDialogState,
    handleCreateGroupFromRepo,
    handleMoveProjectToGroup,
    handleRemoveProjectFromGroup,
    handleRefreshProjectGroup,
    handleRenameProjectGroup,
    handleSubmitProjectGroupName
  }
}
