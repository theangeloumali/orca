import { useAppStore } from '@/store'
import { selectSidebarProjectsShown } from './sidebar-keyboard-cycle-state'
import type { PendingSidebarWorktreeReveal } from '@/store/slices/ui/ui-slice-contract-core'
import type { ProjectGroup } from '../../../../../../shared/project/groups/project-group-types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import {
  getProjectGroupHeaderKey,
  parseProjectGroupHeaderKey,
  PROJECTS_SECTION_GROUP_KEY
} from '../../../../../../shared/sidebar-list/sections/group-keys'
import type { ProjectGroupingModel } from '../../../../../../shared/sidebar-list/sections/project-section-grouping'
import { getRepoExecutionHostId } from '#shared/execution-host/execution-host'

function getProjectIdFromHeaderRowKey(rowKey: string): string | null {
  if (!rowKey.startsWith('project:')) {
    return null
  }
  const withoutPrefix = rowKey.slice('project:'.length)
  const setupSeparator = withoutPrefix.indexOf('::setup:')
  return setupSeparator === -1 ? withoutPrefix : withoutPrefix.slice(0, setupSeparator)
}

function getRepoIdsFromHeaderRowKey(
  rowKey: string,
  repoMap: Map<string, Repo>,
  projectGrouping?: ProjectGroupingModel,
  hostSections = false
): string[] {
  if (rowKey.startsWith('repo:')) {
    return [rowKey.slice('repo:'.length)]
  }
  const setupMarker = '::setup:'
  const setupIndex = rowKey.indexOf(setupMarker)
  if (rowKey.startsWith('project:') && setupIndex !== -1) {
    return [rowKey.slice(setupIndex + setupMarker.length)]
  }
  const projectId = getProjectIdFromHeaderRowKey(rowKey)
  if (!projectId) {
    return []
  }
  const repoIds = new Set<string>()
  for (const setup of projectGrouping?.projectHostSetups ?? []) {
    if (setup.projectId === projectId && repoMap.has(setup.repoId)) {
      repoIds.add(setup.repoId)
    }
  }
  // Machine sections scope a project header to its setups; sourceRepoIds spans every machine.
  if (hostSections) {
    return [...repoIds]
  }
  const project = projectGrouping?.projects.find((candidate) => candidate.id === projectId)
  for (const repoId of project?.sourceRepoIds ?? []) {
    if (repoMap.has(repoId)) {
      repoIds.add(repoId)
    }
  }
  return [...repoIds]
}

function getProjectGroupAncestorKeys(
  projectGroupId: string | null | undefined,
  projectGroups: readonly ProjectGroup[]
): string[] {
  const groupsById = new Map(projectGroups.map((group) => [group.id, group]))
  const keys: string[] = []
  const seen = new Set<string>()
  let currentGroupId = projectGroupId ?? null
  while (currentGroupId && !seen.has(currentGroupId)) {
    const group = groupsById.get(currentGroupId)
    if (!group) {
      break
    }
    seen.add(currentGroupId)
    keys.unshift(getProjectGroupHeaderKey(group.id))
    currentGroupId = group.parentGroupId
  }
  return keys
}

export function getSidebarRowRevealAncestorKeys(args: {
  rowKey: string
  repoMap: Map<string, Repo>
  projectGroups: readonly ProjectGroup[]
  projectGrouping?: ProjectGroupingModel
  /** Machine sections are shown, so a folded `host:<id>` section also hides the row. */
  hostSections?: boolean
}): string[] {
  const hostKey = (record: Parameters<typeof getRepoExecutionHostId>[0] | undefined) =>
    args.hostSections && record ? [`host:${getRepoExecutionHostId(record)}`] : []
  const groupHeader = parseProjectGroupHeaderKey(args.rowKey)
  if (groupHeader) {
    // Why the last copy: same-id host copies render as that one (getDistinctProjectGroups).
    const group = args.projectGroups.findLast((candidate) => candidate.id === groupHeader.groupId)
    return [
      ...hostKey(group),
      ...getProjectGroupAncestorKeys(group?.parentGroupId, args.projectGroups)
    ]
  }
  const keys = new Set<string>()
  for (const repoId of getRepoIdsFromHeaderRowKey(
    args.rowKey,
    args.repoMap,
    args.projectGrouping,
    args.hostSections
  )) {
    const repo = args.repoMap.get(repoId)
    for (const key of [
      ...hostKey(repo),
      ...getProjectGroupAncestorKeys(repo?.projectGroupId, args.projectGroups)
    ]) {
      keys.add(key)
    }
  }
  return [...keys]
}

/** Only a reveal the person asked for opens a section they folded; opening a workspace does not. */
export function staysInFoldedSection(
  request: Pick<PendingSidebarWorktreeReveal, 'unfoldSection'>,
  sectionFolded: boolean
): boolean {
  return sectionFolded && !request.unfoldSection
}

/** A found row lives in the Projects list, so a folded Projects section is its outermost collapsed
 * ancestor: unfold it the same way, and let the reveal rerun with real geometry. True when it toggled. */
export function unfoldProjectsSectionForReveal(args: {
  collapsedGroups: ReadonlySet<string>
  toggleGroup: (key: string) => void
}): boolean {
  // Alone in the sidebar, Projects is open whatever fold is saved, and that fold is kept.
  if (
    !args.collapsedGroups.has(PROJECTS_SECTION_GROUP_KEY) ||
    selectSidebarProjectsShown(useAppStore.getState())
  ) {
    return false
  }
  args.toggleGroup(PROJECTS_SECTION_GROUP_KEY)
  return true
}
