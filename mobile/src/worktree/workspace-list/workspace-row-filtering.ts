import type { ExecutionHostId } from '../../../../src/shared/execution-host/execution-host'
import {
  createFolderParentListing,
  NO_HIDDEN_PROJECTS,
  type HiddenProjectRowRef,
  type HiddenProjects
} from '../../../../src/shared/project/catalog/hidden-projects'
import {
  filterFolderWorkspacesForListingRules,
  filterWorkspaceRows,
  type WorkspaceRowFactReader
} from '../../../../src/shared/workspace-view/workspace-row-filters'
import {
  matchesFindQuery,
  normalizeFindQuery
} from '../../../../src/shared/workspace-view/workspace-find-query'
import { branchRefLabel } from '../../../../src/shared/git/refs/branch-ref-label'
import {
  includesComposedSearchText,
  toComposedSearchQuery
} from '../../../../src/shared/quick-open/quick-open-path-search'
import type { FilterState, Worktree } from './workspace-list-types'
import { hasWorktreeAgentState } from './workspace-list-ordering'
import { resolveWorktreeHostId } from '../row-presentation/worktree-host-context-labels'
import { getWorktreeRowIdentity } from '../row-presentation/worktree-host-row-identity'
import { rowNeedsYou } from './row-agent-states'

// Idle prompts have no recent output; live terminals or unread output still count as active.
export function isWorktreeActive(
  w: Pick<Worktree, 'hasHostSidebarActivity' | 'status' | 'liveTerminalCount'> & {
    unread?: boolean
  }
): boolean {
  return w.hasHostSidebarActivity !== undefined
    ? w.hasHostSidebarActivity
    : Boolean(w.unread) || (w.status ? w.status !== 'inactive' : w.liveTerminalCount > 0)
}

// Older hosts omit the main-worktree flag; use the legacy branch heuristic.
function guessDefaultBranchWorkspace(w: Worktree): boolean {
  if (w.isMainWorktree !== undefined) {
    return w.isMainWorktree && w.branch.trim() !== ''
  }
  const branch = w.branch.replace(/^refs\/heads\//, '')
  return branch === 'main' || branch === 'master'
}

/** The shared hidden-project checks for the host the phone resolves for each row; unknown hosts
 * fall to the shared check's own rule. */
export function phoneHiddenRowChecks(
  repoHostIdByRepoId: ReadonlyMap<string, ExecutionHostId>,
  hiddenProjects: HiddenProjects
): { isHidden: (w: Worktree) => boolean; isFolderProjectAnchor?: (w: Worktree) => boolean } {
  const rowRef = (w: Worktree): HiddenProjectRowRef => ({
    repoId: w.repoId,
    hostId: w.hostId ?? repoHostIdByRepoId.get(w.repoId)
  })
  const { isFolderProjectAnchor } = hiddenProjects
  return {
    isHidden: (w) => hiddenProjects.isRowHidden(rowRef(w)),
    ...(isFolderProjectAnchor
      ? { isFolderProjectAnchor: (w: Worktree) => isFolderProjectAnchor(rowRef(w)) }
      : {})
  }
}

function phoneRowFacts(
  worktrees: readonly Worktree[],
  repoHostIdByRepoId: ReadonlyMap<string, ExecutionHostId>,
  hiddenProjects: HiddenProjects,
  parentByChild: ReadonlyMap<string, string>,
  hasAgentState: boolean
): WorkspaceRowFactReader<Worktree> {
  const { isHidden, isFolderProjectAnchor } = phoneHiddenRowChecks(
    repoHostIdByRepoId,
    hiddenProjects
  )
  const isListedByFolderParent = createFolderParentListing(
    (id) => parentByChild.get(id),
    isFolderProjectAnchor
      ? new Set(worktrees.filter(isFolderProjectAnchor).map(getWorktreeRowIdentity))
      : undefined
  )
  return {
    isArchived: (w) => w.isArchived === true,
    isInHiddenProject: (w) => isHidden(w) && !isListedByFolderParent(getWorktreeRowIdentity(w)),
    isProjectHidden: hiddenProjects.isProjectHidden,
    isFolderWorkspace: (w) => w.workspaceKind === 'folder-workspace',
    repoId: (w) => w.repoId,
    hostId: (w) => resolveWorktreeHostId(w, repoHostIdByRepoId),
    isOtherClient: (w) => w.desktopOtherClient === true,
    isDefaultBranch: (w) => w.defaultBranch ?? guessDefaultBranchWorkspace(w),
    isAutomationCreated: (w) => w.automationCreated === true,
    isCliCreated: (w) => w.cliCreated === true,
    isDetachedHead: (w) => w.detachedHead === true,
    // Why the guess: #8873's exemption must fail open on hosts that predate isMainWorktree.
    isMainWorktree: (w) => w.isMainWorktree ?? guessDefaultBranchWorkspace(w),
    isSleeping: (w) => !isWorktreeActive(w),
    // Lost contact is unverifiable, never gone, as the feed reads it (activityHasRunningTerminal).
    hasRunningTerminal: (w) => w.liveTerminalCount > 0 || (w.unverifiableTerminalCount ?? 0) > 0,
    // An older desktop sends no agent state; without the fact, Needs you keeps every row.
    ...(hasAgentState ? { needsYou: rowNeedsYou } : {})
  }
}

// Folders skip the row pass's Needs you check; the shared rule applies Active only and Needs you to
// them, keeping those a listed row nests under.
function withListedFolderAncestors(
  worktrees: readonly Worktree[],
  filters: FilterState,
  read: WorkspaceRowFactReader<Worktree>,
  parentByChild: ReadonlyMap<string, string>
): Worktree[] {
  const listed = filterWorkspaceRows(worktrees, filters, read)
  if (!filters.showOnlyRunningTerminals && !filters.showOnlyNeedsYou) {
    return listed
  }
  const folders = filterWorkspaceRows(
    worktrees,
    { ...filters, showOnlyRunningTerminals: false },
    read
  ).filter(read.isFolderWorkspace)
  const listedRows = listed.filter((w) => !read.isFolderWorkspace(w))
  const kept = new Set<Worktree>([
    ...listedRows,
    ...filterFolderWorkspacesForListingRules(folders, filters, {
      hasRunningTerminal: read.hasRunningTerminal,
      needsYou: read.needsYou,
      identityOf: getWorktreeRowIdentity,
      listedRowIdentities: listedRows.map(getWorktreeRowIdentity),
      parentIdentityOf: (identity) => parentByChild.get(identity)
    })
  ])
  return worktrees.filter((w) => kept.has(w))
}

/** A list cut down to matches: empty groups drop out, as the desktop drops them. */
export function isListNarrowed(search: string, filters: FilterState): boolean {
  return (
    normalizeFindQuery(search).length > 0 ||
    filters.showOnlyRunningTerminals === true ||
    filters.showOnlyNeedsYou === true
  )
}

export function filterWorktrees(
  worktrees: Worktree[],
  filters: FilterState,
  search: string,
  repoHostIdByRepoId: ReadonlyMap<string, ExecutionHostId> = new Map(),
  hiddenProjects: HiddenProjects = NO_HIDDEN_PROJECTS,
  /** The list's nesting; a hidden project's row under a folder workspace stays listed. */
  childrenByParentIdentity?: ReadonlyMap<string, readonly Worktree[]>,
  extraSearchMatch?: (worktree: Worktree) => boolean
): Worktree[] {
  const parentByChild = new Map(
    [...(childrenByParentIdentity ?? [])].flatMap(([parent, children]) =>
      children.map((child) => [getWorktreeRowIdentity(child), parent] as const)
    )
  )
  const read = phoneRowFacts(
    worktrees,
    repoHostIdByRepoId,
    hiddenProjects,
    parentByChild,
    worktrees.some(hasWorktreeAgentState)
  )
  const result = withListedFolderAncestors(worktrees, filters, read, parentByChild)
  const query = normalizeFindQuery(search)
  if (!query) {
    return result
  }
  const composed = toComposedSearchQuery(search.trim())
  const extraDescendants = new Set<string>()
  if (extraSearchMatch && childrenByParentIdentity?.size) {
    const queue = result.filter(extraSearchMatch).map(getWorktreeRowIdentity)
    while (queue.length > 0) {
      for (const child of childrenByParentIdentity.get(queue.pop()!) ?? []) {
        const id = getWorktreeRowIdentity(child)
        if (!extraDescendants.has(id)) {
          extraDescendants.add(id)
          queue.push(id)
        }
      }
    }
  }
  return result.filter(
    (w) =>
      matchesFindQuery([w.displayName, branchRefLabel(w.branch), w.repo], query) ||
      [w.displayName, branchRefLabel(w.branch), w.repo].some((field) =>
        includesComposedSearchText(field.toLowerCase(), composed)
      ) ||
      extraSearchMatch?.(w) === true ||
      extraDescendants.has(getWorktreeRowIdentity(w))
  )
}
