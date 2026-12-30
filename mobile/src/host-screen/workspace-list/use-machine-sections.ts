import { useMemo } from 'react'
import {
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId,
  type ExecutionHostId
} from '../../../../src/shared/execution-host/execution-host'
import {
  builtInPalette,
  type SidebarContrastPalette
} from '../../../../src/shared/execution-host/host-tint-contrast'
import { getHostContextLabel } from '../../../../src/shared/worktree/row-display/host-context-labels'
import { getProjectGroupExecutionHostIdForRows } from '../../../../src/shared/sidebar-list/hosts/host-filtering'
import { createProjectGroupHostLookup } from '../../../../src/shared/sidebar-list/hosts/project-group-host-ids'
import { parseProjectGroupHeaderKey } from '../../../../src/shared/sidebar-list/sections/group-keys'
import {
  filterWorktrees,
  isListNarrowed
} from '../../worktree/workspace-list/workspace-row-filtering'
import { rowFiltersForView } from '../../worktree/workspace-list/workspace-view-settings'
import { paletteForScheme } from '../../theme/mobile-theme'
import { resolveWorktreeHostId } from '../../worktree/row-presentation/worktree-host-context-labels'
import { getWorktreeRowIdentity } from '../../worktree/row-presentation/worktree-host-row-identity'
import {
  groupSectionsByMachine,
  machineStatusFromHealth
} from '../../worktree/workspace-list/machine-sections'
import type { HostScreenState } from '../use-host-screen-state'
import type { HostListSections } from './use-host-list-sections'
import type { Section, Worktree } from '../../worktree/workspace-list/workspace-list-types'

// Module constant: hostTintPercents caches by this array's identity.
const PHONE_TINT_PALETTES: readonly SidebarContrastPalette[] = (['light', 'dark'] as const).map(
  (scheme) => {
    const palette = paletteForScheme(scheme)
    const washPercent = scheme === 'dark' ? 10 : 8
    return builtInPalette(palette.bgBase, palette.textMuted, palette.textPrimary, washPercent)
  }
)

export type MachineSectionsState = Pick<
  HostScreenState,
  | 'view'
  | 'search'
  | 'hostAppearanceById'
  | 'hostHealthById'
  | 'hostLabelById'
  | 'hostPlatform'
  | 'repoHostIdByRepoId'
  | 'servedProjectSections'
  | 'desktopRepos'
  | 'hostProjectGroups'
>

const NOTHING_FOLDED: ReadonlySet<string> = new Set()

function distinctRows(sections: readonly Section[]): Worktree[] {
  const rows = sections.flatMap(({ data }) => data.map(({ row }) => row))
  return [...new Map(rows.map((row) => [getWorktreeRowIdentity(row), row])).values()]
}

/** The list under one header per computer when its rows span several and Machines is on. */
function useMachineSections(
  state: MachineSectionsState,
  base: HostListSections,
  /** The host's rows before filters; each machine header counts those the filters keep. */
  rows: readonly Worktree[]
): HostListSections {
  // A view cached before the toggle existed has no value, which reads as on.
  const enabled = state.view.groupByMachine !== false
  const { hostAppearanceById, hostHealthById, hostLabelById, hostPlatform, repoHostIdByRepoId } =
    state
  const { view, search } = state
  const { hiddenProjects, rawSections } = base
  const isSearching = search.trim().length > 0
  const rowCountByHost = useMemo(() => {
    // As the desktop's machine badge: what the filters list, whether or not a group is folded.
    const listed = isSearching
      ? distinctRows(rawSections)
      : filterWorktrees([...rows], rowFiltersForView(view), '', repoHostIdByRepoId, hiddenProjects)
    const counts = new Map<string, number>()
    for (const row of listed) {
      const hostId = resolveWorktreeHostId(row, repoHostIdByRepoId)
      counts.set(hostId, (counts.get(hostId) ?? 0) + 1)
    }
    return counts
  }, [rows, view, isSearching, rawSections, repoHostIdByRepoId, hiddenProjects])
  const repos = state.servedProjectSections?.repos ?? state.desktopRepos
  const projectGroups = state.servedProjectSections?.projectGroups ?? state.hostProjectGroups
  const hostIdsOfHeader = useMemo(() => {
    const projectHostIdsOf = createProjectGroupHostLookup(
      repos,
      projectGroups,
      LOCAL_EXECUTION_HOST_ID
    )
    const groupById = new Map(projectGroups.map((group) => [group.id, group]))
    const filters = rowFiltersForView(view)
    const isNarrowed = isListNarrowed(search, filters) || filters.filterRepoIds.length > 0
    return (section: Section): readonly ExecutionHostId[] => {
      const group = groupById.get(parseProjectGroupHeaderKey(section.key)?.groupId ?? '')
      if (!group) {
        return [
          (section.repo && repoHostIdByRepoId.get(section.repo.id)) || LOCAL_EXECUTION_HOST_ID
        ]
      }
      const listed = projectHostIdsOf(group.id).filter(
        (hostId) => !isNarrowed || rowCountByHost.has(hostId)
      )
      return listed.length > 0
        ? listed
        : [getProjectGroupExecutionHostIdForRows(group, LOCAL_EXECUTION_HOST_ID)]
    }
  }, [repos, projectGroups, view, search, repoHostIdByRepoId, rowCountByHost])
  return useMemo(() => {
    if (!enabled) {
      return base
    }
    const grouped = groupSectionsByMachine({
      sections: base.rawSections,
      collapsedGroups: isSearching ? NOTHING_FOLDED : base.collapsedGroups,
      hostIdOfItem: ({ row }) => resolveWorktreeHostId(row, repoHostIdByRepoId),
      hostIdsOfHeader,
      labelOf: (hostId) => getHostContextLabel(hostId, { hostLabelById, hostPlatform }),
      statusOf: (hostId) =>
        machineStatusFromHealth(
          parseExecutionHostId(hostId)?.kind === 'local' ? 'local' : hostHealthById.get(hostId)
        ),
      overrides: hostAppearanceById,
      palettes: PHONE_TINT_PALETTES,
      rowCountOf: (hostId) => rowCountByHost.get(hostId) ?? 0
    })
    return grouped ? { ...base, ...grouped } : base
  }, [
    enabled,
    base,
    hostAppearanceById,
    hostHealthById,
    hostLabelById,
    hostPlatform,
    repoHostIdByRepoId,
    rowCountByHost,
    hostIdsOfHeader,
    isSearching
  ])
}

/** Wraps a list hook so its sections fall under one header per computer. */
export function withMachineSections<
  Inputs extends { state: MachineSectionsState; displayWorktrees: readonly Worktree[] }
>(useBase: (inputs: Inputs) => HostListSections): (inputs: Inputs) => HostListSections {
  return function useMachineListSections(inputs) {
    return useMachineSections(inputs.state, useBase(inputs), inputs.displayWorktrees)
  }
}
