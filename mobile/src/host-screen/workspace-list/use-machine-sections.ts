import { useMemo } from 'react'
import {
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId
} from '../../../../src/shared/execution-host/execution-host'
import {
  builtInPalette,
  type SidebarContrastPalette
} from '../../../../src/shared/execution-host/host-tint-contrast'
import { getHostContextLabel } from '../../../../src/shared/worktree/row-display/host-context-labels'
import { filterWorktrees } from '../../worktree/workspace-list/workspace-row-filtering'
import { rowFiltersForView } from '../../worktree/workspace-list/workspace-view-settings'
import { paletteForScheme } from '../../theme/mobile-theme'
import { resolveWorktreeHostId } from '../../worktree/row-presentation/worktree-host-context-labels'
import {
  groupSectionsByMachine,
  machineStatusFromHealth
} from '../../worktree/workspace-list/machine-sections'
import type { HostScreenState } from '../use-host-screen-state'
import type { HostListSections } from './use-host-list-sections'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'

// Module constant: hostTintPercents caches by this array's identity.
const PHONE_TINT_PALETTES: readonly SidebarContrastPalette[] = (['light', 'dark'] as const).map(
  (scheme) => {
    const palette = paletteForScheme(scheme)
    const washPercent = scheme === 'dark' ? 10 : 8
    return builtInPalette(palette.bgBase, palette.textMuted, palette.textPrimary, washPercent)
  }
)

/** The list under one header per computer when its rows span several and Machines is on. */
function useMachineSections(
  state: HostScreenState,
  base: HostListSections,
  /** The host's rows before filters; each machine header counts those the filters keep. */
  rows: readonly Worktree[]
): HostListSections {
  // A view cached before the toggle existed has no value, which reads as on.
  const enabled = state.view.groupByMachine !== false
  const { hostAppearanceById, hostHealthById, hostLabelById, hostPlatform, repoHostIdByRepoId } =
    state
  const { view, search } = state
  const { hiddenProjects } = base
  const rowCountByHost = useMemo(() => {
    // As the desktop's machine badge: what the filters list, whether or not a group is folded.
    const listed = filterWorktrees(
      [...rows],
      rowFiltersForView(view),
      search,
      repoHostIdByRepoId,
      hiddenProjects
    )
    const counts = new Map<string, number>()
    for (const row of listed) {
      const hostId = resolveWorktreeHostId(row, repoHostIdByRepoId)
      counts.set(hostId, (counts.get(hostId) ?? 0) + 1)
    }
    return counts
  }, [rows, view, search, repoHostIdByRepoId, hiddenProjects])
  return useMemo(() => {
    if (!enabled) {
      return base
    }
    const grouped = groupSectionsByMachine({
      sections: base.rawSections,
      collapsedGroups: base.collapsedGroups,
      hostIdOfItem: ({ row }) => resolveWorktreeHostId(row, repoHostIdByRepoId),
      hostIdOfSection: (section) =>
        (section.repo && repoHostIdByRepoId.get(section.repo.id)) || LOCAL_EXECUTION_HOST_ID,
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
    rowCountByHost
  ])
}

/** Wraps a list hook so its sections fall under one header per computer. */
export function withMachineSections<
  Inputs extends { state: HostScreenState; displayWorktrees: readonly Worktree[] }
>(useBase: (inputs: Inputs) => HostListSections): (inputs: Inputs) => HostListSections {
  return function useMachineListSections(inputs) {
    return useMachineSections(inputs.state, useBase(inputs), inputs.displayWorktrees)
  }
}
