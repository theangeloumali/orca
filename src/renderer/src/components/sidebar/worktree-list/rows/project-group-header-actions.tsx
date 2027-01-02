import React, { useState } from 'react'
import { Ellipsis, Plus } from 'lucide-react'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { useLatchedOpen } from '@/hooks/use-latched-open'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/class-names'
import { keepPaneFocusPressProps } from '@/lib/overlay-interaction/focus-keeping-press'
import { useTranslate } from '@/i18n/use-translate'
import { getFolderWorkspacePathStatusDescription } from '@/lib/workspace/paths/folder-workspace-path-status'
import type { ProjectGroup } from '../../../../../../shared/project/groups/project-group-types'
import type { FolderWorkspacePathStatus } from '../../../../../../shared/folder-workspaces/folder-workspace-path-status'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { ShownGroupColor } from './appearance-controls'
import { REPO_HEADER_ACTION_BUTTON_CLASS } from './repo-header-action-button-class'
import { SectionCollapseAllButton } from '../controls/SectionCollapseAllButton'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import {
  useProjectGroupSubtreeCollapse,
  useVisibleProjectGroupSubtreeProjectCount
} from './use-project-group-subtree-collapse'
import { ProjectActivityMarks } from './ProjectActivityMarks'
import {
  useProjectGroupAgentActivityCounts,
  useProjectGroupWorkspaceScope,
  useProjectGroupSubtreeIds
} from './use-project-group-agent-activity-counts'
import {
  handleRepoHeaderActionPointerDown,
  stopRepoHeaderKeyboardToggle
} from './header-event-guards'

const LazyProjectGroupHeaderMenuContent = lazyWithRetry(
  () =>
    import('./ProjectGroupHeaderMenuContent').then((module) => ({
      default: module.ProjectGroupHeaderMenuContent
    })),
  { reloadKey: 'project-group-header-menu-content' }
)

export function ProjectGroupHeaderMenu({
  groupId,
  shownColor,
  hostId,
  label,
  projectGroup,
  onRefreshProjectGroup,
  onRename,
  onDelete,
  projectGroups,
  onCreateSubgroup,
  onMoveGroup,
  collapsedGroups,
  onToggleSubtree
}: {
  groupId: string
  /** The color this header shows, from the row-appearance map. */
  shownColor?: ShownGroupColor
  /** The list's displayed fold, so collapse-all follows the filter session. */
  collapsedGroups?: ReadonlySet<string>
  onToggleSubtree?: (groupId: string) => boolean
  /** Owner host of the group row, so rename/delete route to the host that holds it. */
  hostId?: ExecutionHostId
  label: string
  projectGroup: ProjectGroup | null
  onRefreshProjectGroup?: (projectGroup: ProjectGroup) => void
  onRename: (groupId: string, currentName: string, hostId?: ExecutionHostId) => void
  onDelete: (groupId: string, groupName: string, hostId?: ExecutionHostId) => void
  projectGroups?: readonly ProjectGroup[]
  onCreateSubgroup?: (groupId: string, groupName: string, hostId?: ExecutionHostId) => void
  onMoveGroup?: (groupId: string, parentGroupId: string | null, hostId?: ExecutionHostId) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const hasOpened = useLatchedOpen(open)
  return (
    <>
      {collapsedGroups && onToggleSubtree ? (
        <ProjectGroupCollapseAllButton
          groupId={groupId}
          label={label}
          collapsedGroups={collapsedGroups}
          onToggleSubtree={onToggleSubtree}
        />
      ) : null}
      <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className={REPO_HEADER_ACTION_BUTTON_CLASS}
            data-repo-header-action=""
            aria-label={t(
              'auto.components.sidebar.WorktreeList.79465e9034',
              'Group actions for {{value0}}',
              { value0: label }
            )}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={stopRepoHeaderKeyboardToggle}
            onPointerDown={handleRepoHeaderActionPointerDown}
          >
            <Ellipsis className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
        {hasOpened ? (
          <React.Suspense fallback={null}>
            <LazyProjectGroupHeaderMenuContent
              groupId={groupId}
              hostId={hostId}
              label={label}
              projectGroup={projectGroup}
              onRefreshProjectGroup={onRefreshProjectGroup}
              onRename={onRename}
              onDelete={onDelete}
              shownColor={shownColor}
              projectGroups={projectGroups}
              onCreateSubgroup={onCreateSubgroup}
              onMoveGroup={onMoveGroup}
            />
          </React.Suspense>
        ) : null}
      </DropdownMenu>
    </>
  )
}

/** "7 projects · 1 needs you" on a folded group header; gone once the group is open. */
export function ProjectGroupFoldedSummary({
  groupId,
  collapsed
}: {
  groupId: string
  /** The header's displayed fold, which a filter session may differ from the saved one. */
  collapsed: boolean
}): React.JSX.Element | null {
  // Why split: an open group mounts no counting subscriptions at all.
  return collapsed ? <FoldedGroupCounts groupId={groupId} /> : null
}

function FoldedGroupCounts({ groupId }: { groupId: string }): React.JSX.Element {
  const t = useTranslate()
  const subtreeGroupIds = useProjectGroupSubtreeIds(groupId)
  const projectCount = useVisibleProjectGroupSubtreeProjectCount(subtreeGroupIds)
  const { needsYou } = useProjectGroupAgentActivityCounts(subtreeGroupIds)
  const scope = useProjectGroupWorkspaceScope(subtreeGroupIds)
  const projectsText = t(
    'auto.components.sidebar.WorktreeList.groupSummaryProjects',
    '{{count}} projects',
    {
      count: projectCount,
      defaultValue_one: '{{count}} project'
    }
  )
  const needsYouText = t(
    'auto.components.sidebar.WorktreeList.groupSummaryNeedsYou',
    '{{count}} need you',
    {
      count: needsYou,
      defaultValue_one: '{{count}} needs you'
    }
  )
  const summaryClassName =
    'min-w-0 truncate text-[11px] font-normal leading-4 text-muted-foreground tabular-nums'
  if (needsYou === 0) {
    return (
      <>
        <span className={summaryClassName}>{projectsText}</span>
        <ProjectActivityMarks scope={scope} />
      </>
    )
  }
  // The visual "·" separator is hidden; screen readers get one comma-joined phrase.
  return (
    <>
      <span className={summaryClassName}>
        <span className="sr-only">
          {t(
            'auto.components.sidebar.WorktreeList.groupSummaryLabel',
            '{{projects}}, {{needsYou}}',
            {
              projects: projectsText,
              needsYou: needsYouText
            }
          )}
        </span>
        <span aria-hidden>
          {projectsText}
          {' · '}
          <span className="text-agent-question">{needsYouText}</span>
        </span>
      </span>
      <ProjectActivityMarks scope={scope} />
    </>
  )
}

// Marks the toggle as a header action so its click never also folds the group row.
const COLLAPSE_ALL_TOGGLE_ATTRIBUTES: Record<`data-${string}`, string> = {
  'data-repo-header-action': ''
}

function ProjectGroupCollapseAllButton({
  groupId,
  label,
  collapsedGroups,
  onToggleSubtree
}: {
  groupId: string
  label: string
  collapsedGroups: ReadonlySet<string>
  onToggleSubtree: (groupId: string) => boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const { hasSubtree, allCollapsed } = useProjectGroupSubtreeCollapse(groupId, collapsedGroups)
  if (!hasSubtree) {
    return null
  }
  const altKey = getShortcutPlatform() === 'darwin' ? '⌥' : 'Alt'
  return (
    <span className="contents" onPointerDown={handleRepoHeaderActionPointerDown}>
      <SectionCollapseAllButton
        allCollapsed={allCollapsed}
        onToggle={() => onToggleSubtree(groupId)}
        collapseLabel={t(
          'auto.components.sidebar.WorktreeList.collapseAllInGroup',
          'Collapse all in {{value0}}',
          { value0: label }
        )}
        expandLabel={t(
          'auto.components.sidebar.WorktreeList.expandAllInGroup',
          'Expand all in {{value0}}',
          { value0: label }
        )}
        shortcut={{
          keys: [altKey, t('auto.components.sidebar.WorktreeList.clickKeyLabel', 'Click')],
          doubleTap: false
        }}
        toggleAttributes={COLLAPSE_ALL_TOGGLE_ATTRIBUTES}
      />
    </span>
  )
}

export function ProjectGroupCreateWorkspaceButton({
  projectGroup,
  label,
  pathStatus,
  disabled,
  onCreate
}: {
  projectGroup: ProjectGroup
  label: string
  pathStatus: FolderWorkspacePathStatus | null
  disabled: boolean
  onCreate: (projectGroup: ProjectGroup) => void
}): React.JSX.Element {
  const t = useTranslate()
  const createLabel = t(
    'auto.components.sidebar.WorktreeList.bd37a57ac8',
    'Create workspace for {{value0}}',
    { value0: label }
  )
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          data-repo-header-action=""
          className={cn(
            REPO_HEADER_ACTION_BUTTON_CLASS,
            disabled &&
              'cursor-not-allowed text-muted-foreground/60 hover:bg-transparent hover:text-muted-foreground/60'
          )}
          aria-label={createLabel}
          {...keepPaneFocusPressProps}
          aria-disabled={disabled}
          onKeyDown={stopRepoHeaderKeyboardToggle}
          onPointerDown={handleRepoHeaderActionPointerDown}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            if (disabled) {
              return
            }
            onCreate(projectGroup)
          }}
        >
          <Plus className="size-3" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        {pathStatus?.exists === false
          ? getFolderWorkspacePathStatusDescription(pathStatus, t)
          : createLabel}
      </TooltipContent>
    </Tooltip>
  )
}
