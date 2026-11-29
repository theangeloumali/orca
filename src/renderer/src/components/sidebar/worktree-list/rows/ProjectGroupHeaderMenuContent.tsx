import React from 'react'
import { FolderPlus, RefreshCw } from 'lucide-react'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import type { ProjectGroup } from '../../../../../../shared/project/groups/project-group-types'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { getFolderProjectGroupRefreshHandler } from './project-group-folder-refresh'
import { useProjectGroupAppearanceControls, type ShownGroupColor } from './appearance-controls'
import { AppearanceMenuItems } from './AppearanceMenuItems'
import { useOpenGroupColorDialog } from './GroupColorDialogHost'
import { ProjectGroupMoveSubmenu } from './ProjectGroupMoveSubmenu'
import { useRuntimeEnvironmentCapability } from '@/runtime/rpc/compatibility/use-runtime-environment-capability'
import { PROJECT_GROUP_PARENT_UPDATE_RUNTIME_CAPABILITY } from '../../../../../../shared/remote-runtime/protocol/worktree-runtime-capabilities'
import { stopRepoHeaderMenuEvent } from './header-event-guards'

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
  shownColor: ShownGroupColor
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
  const appearance = useProjectGroupAppearanceControls(groupId, shownColor)
  const openColorDialog = useOpenGroupColorDialog()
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
      <DropdownMenuItem onSelect={() => onRename(groupId, label, hostId)}>
        {t('auto.components.sidebar.WorktreeList.4d7b73658c', 'Rename group')}
      </DropdownMenuItem>
      <DropdownMenuItem variant="destructive" onSelect={() => onDelete(groupId, label, hostId)}>
        {t('auto.components.sidebar.WorktreeList.902115cdbe', 'Delete group')}
      </DropdownMenuItem>
    </DropdownMenuContent>
  )
}
