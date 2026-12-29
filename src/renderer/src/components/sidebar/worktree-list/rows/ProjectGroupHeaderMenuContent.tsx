import React from 'react'
import { isSecondaryAppWindow } from '@/lib/workspace/ownership/window-ownership-client'
import { FolderPlus, Layers, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu'
import { applyMultiRepoProjectUpgradeResult } from '@/lib/workspace/project-group-upgrade'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import { useTranslate } from '@/i18n/use-translate'
import type { ProjectGroup } from '../../../../../../shared/project/groups/project-group-types'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import { getFolderProjectGroupRefreshHandler } from './project-group-folder-refresh'
import { useProjectGroupAppearanceControls, type ShownGroupColor } from './appearance-controls'
import { AppearanceMenuItems } from './AppearanceMenuItems'
import { useOpenGroupColorDialog } from './GroupColorDialogHost'
import { ProjectGroupMoveSubmenu } from './ProjectGroupMoveSubmenu'
import { useRuntimeEnvironmentCapability } from '@/runtime/rpc/compatibility/use-runtime-environment-capability'
import { PROJECT_GROUP_PARENT_UPDATE_RUNTIME_CAPABILITY } from '#shared/remote-runtime/protocol/worktree-runtime-capabilities'
import { stopRepoHeaderMenuEvent } from './header-event-guards'

function ProjectGroupColorMenuItems({
  groupId,
  shownColor
}: {
  groupId: string
  shownColor: ShownGroupColor
}): React.JSX.Element {
  const t = useTranslate()
  const appearance = useProjectGroupAppearanceControls(groupId, shownColor)
  const openColorDialog = useOpenGroupColorDialog()
  return (
    <>
      <DropdownMenuSeparator />
      <AppearanceMenuItems
        controls={appearance}
        swatchLabel={(color) =>
          t(
            'auto.components.sidebar.WorktreeList.groupColorSwatch',
            'Use {{color}} for this group',
            {
              color
            }
          )
        }
        onCustomColor={() => openColorDialog({ groupId, ...shownColor })}
      />
      <DropdownMenuSeparator />
    </>
  )
}

export function ProjectGroupHeaderMenuContent({
  groupId,
  hostId,
  label,
  projectGroup,
  onRefreshProjectGroup,
  onRename,
  onDelete,
  shownColor,
  projectGroups,
  onCreateSubgroup,
  onMoveGroup
}: {
  groupId: string
  hostId?: ExecutionHostId
  label: string
  projectGroup: ProjectGroup | null
  onRefreshProjectGroup?: (projectGroup: ProjectGroup) => void
  onRename: (groupId: string, currentName: string, hostId?: ExecutionHostId) => void
  onDelete: (groupId: string, groupName: string, hostId?: ExecutionHostId) => void
  shownColor?: ShownGroupColor
  projectGroups?: readonly ProjectGroup[]
  onCreateSubgroup?: (groupId: string, groupName: string, hostId?: ExecutionHostId) => void
  onMoveGroup?: (groupId: string, parentGroupId: string | null, hostId?: ExecutionHostId) => void
}): React.JSX.Element {
  const t = useTranslate()
  const onRefresh = getFolderProjectGroupRefreshHandler(projectGroup, onRefreshProjectGroup)
  // Moving needs the server's parent-update capability (an older one drops parentGroupId and still
  // reports success); creating a subgroup does not, since every server accepts a parent on create.
  const runtimeEnvironmentId = hostId?.startsWith('runtime:')
    ? hostId.slice('runtime:'.length)
    : null
  const remoteSupportsNesting = useRuntimeEnvironmentCapability(
    runtimeEnvironmentId,
    PROJECT_GROUP_PARENT_UPDATE_RUNTIME_CAPABILITY
  )
  const nestingSupported = runtimeEnvironmentId === null || remoteSupportsNesting
  const canUpgradeToMultiRepo = Boolean(
    projectGroup &&
    projectGroup.createdFrom === 'folder-scan' &&
    projectGroup.parentPath &&
    !projectGroup.parentGroupId &&
    !projectGroup.connectionId &&
    (!hostId || hostId === LOCAL_EXECUTION_HOST_ID)
  )
  const handleUpgrade = (): void => {
    void window.api.projectGroups
      .upgradeToMultiRepoProject({ groupId })
      .then(async (result) => {
        if (result.upgraded) {
          await applyMultiRepoProjectUpgradeResult(result)
          if (result.sessionRekeyFailed) {
            toast.warning(
              t(
                'settings.projectGroup.upgradedToMultiRepoSessionRekeyWarning',
                'Upgraded "{{name}}" to a Multi-Repo Project, but existing chats could not be re-linked yet. Restart Orca to finish linking them.',
                { name: label }
              )
            )
          } else {
            toast.success(
              t(
                'settings.projectGroup.upgradedToMultiRepo',
                'Upgraded "{{name}}" to a Multi-Repo Project',
                { name: label }
              )
            )
          }
        }
      })
      .catch((error: unknown) => {
        toast.error(readIpcErrorDetail(error) ?? String(error))
      })
  }
  return (
    <DropdownMenuContent
      align="end"
      side="bottom"
      sideOffset={6}
      // Why: Radix portals keep React bubbling through the project header; block menu events from arming row drag/collapse.
      onPointerDown={stopRepoHeaderMenuEvent}
      onMouseDown={stopRepoHeaderMenuEvent}
      onPointerUp={stopRepoHeaderMenuEvent}
      onMouseUp={stopRepoHeaderMenuEvent}
      onClick={stopRepoHeaderMenuEvent}
      onKeyDown={stopRepoHeaderMenuEvent}
    >
      {canUpgradeToMultiRepo ? (
        <DropdownMenuItem onSelect={handleUpgrade}>
          <Layers className="size-3.5" />
          {t('settings.projectGroup.upgradeButton', 'Upgrade to Multi-Repo Project')}
        </DropdownMenuItem>
      ) : null}
      {onRefresh ? (
        <DropdownMenuItem onSelect={onRefresh}>
          <RefreshCw className="size-3.5" />
          {t('auto.components.sidebar.WorktreeList.refreshProjectGroup', 'Refresh projects')}
        </DropdownMenuItem>
      ) : null}
      {onCreateSubgroup ? (
        <DropdownMenuItem onSelect={() => onCreateSubgroup(groupId, label, hostId)}>
          <FolderPlus className="size-3.5" />
          {t('auto.components.sidebar.WorktreeList.newSubgroup', 'New subgroup…')}
        </DropdownMenuItem>
      ) : null}
      {onMoveGroup && projectGroups ? (
        <ProjectGroupMoveSubmenu
          groupId={groupId}
          hostId={hostId}
          projectGroups={projectGroups}
          disabled={!nestingSupported}
          onMove={onMoveGroup}
        />
      ) : null}
      {shownColor ? <ProjectGroupColorMenuItems groupId={groupId} shownColor={shownColor} /> : null}
      <DropdownMenuItem onSelect={() => onRename(groupId, label, hostId)}>
        {t('auto.components.sidebar.WorktreeList.4d7b73658c', 'Rename group')}
      </DropdownMenuItem>
      {/* Another window may show only some of the group's projects. */}
      {!isSecondaryAppWindow() && (
        <DropdownMenuItem variant="destructive" onSelect={() => onDelete(groupId, label, hostId)}>
          {t('auto.components.sidebar.WorktreeList.902115cdbe', 'Delete group')}
        </DropdownMenuItem>
      )}
    </DropdownMenuContent>
  )
}
