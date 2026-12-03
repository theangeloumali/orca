import { useCallback, useMemo, useState } from 'react'
import { ORCA_SIDEBAR_INPUTS_IS_MAIN } from '../../../../src/shared/sidebar-list/feed/sidebar-inputs-switch'
import { buildProjectSectionCatalog } from '../../worktree/project-sections/project-section-catalog'
import { useWorkspaceSections } from '../../worktree/use-workspace-sections'
import { useLastVisitedWorktreeOnHost } from '../../worktree/navigation/use-last-visited-worktree-on-host'
import { rowFiltersForView } from '../../worktree/workspace-list/workspace-view-settings'
import { isProjectListRow } from '../../bots/host-bot-sections'
import { useHostBotSections } from '../../bots/use-host-bot-sections'
import { useHostBotsShownAll } from '../../bots/host-bots-shown-all-store'
import { drawnHostBotSections } from '../../bots/host-bots-cap'
import { indexHiddenProjects } from '../../../../src/shared/project/catalog/hidden-projects'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../src/shared/execution-host/execution-host'
import {
  useCollapsedGroups,
  useLineageStores,
  type BaseListInputs,
  type HostListSections,
  type HostListSectionsInputs
} from './host-list-sections-shared'
import { useFeedHostListSections } from './use-feed-host-list-sections'
import { useMachineSections } from './use-machine-sections'

function useLegacyHostListSections({
  displayWorktrees,
  allHostRows,
  hostContextOf,
  hostInstallationId,
  state
}: BaseListInputs): HostListSections {
  const projectCatalog = useMemo(
    () =>
      buildProjectSectionCatalog(
        state.servedProjectSections,
        state.desktopRepos,
        state.hostProjectGroups,
        state.view.filters.visibleHostIds,
        state.view.projectOrderBy
      ),
    [
      state.servedProjectSections,
      state.desktopRepos,
      state.hostProjectGroups,
      state.view.filters.visibleHostIds,
      state.view.projectOrderBy
    ]
  )
  const collapsedGroups = useCollapsedGroups(state)
  const rowFilters = useMemo(() => rowFiltersForView(state.view), [state.view])
  const lineageStores = useLineageStores({ hostInstallationId, state })
  const sectionsResult = useWorkspaceSections({
    displayWorktrees,
    allHostRows,
    hostContextOf,
    sortMode: state.view.sortBy,
    filters: rowFilters,
    search: state.search,
    groupMode: state.view.groupBy,
    pinnedIds: state.pinnedIds,
    showPinnedInGroups: state.showPinnedInGroups,
    projectCatalog,
    filterCatalogRepos: state.servedProjectSections?.repos ?? state.desktopRepos,
    collapsedGroups,
    workspaceStatuses: state.view.workspaceStatuses,
    repoHostIdByRepoId: state.repoHostIdByRepoId,
    lineageStores
  })
  return {
    ...sectionsResult,
    collapsedGroups,
    projectOrderBy: projectCatalog.projectOrderBy,
    hiddenProjects: indexHiddenProjects(projectCatalog.repos, LOCAL_EXECUTION_HOST_ID)
  }
}

const useBaseHostListSections = ORCA_SIDEBAR_INPUTS_IS_MAIN
  ? useFeedHostListSections
  : useLegacyHostListSections

export function useHostListSections(inputs: HostListSectionsInputs): HostListSections {
  const { bots, displayWorktrees, state } = inputs
  const collapsedGroups = useCollapsedGroups(state)
  const lastVisited = useLastVisitedWorktreeOnHost(inputs.hostId)
  const lineageStores = useLineageStores(inputs)
  // Show paused holds for the search it was asked in.
  const [showPausedFor, setShowPausedFor] = useState<string | null>(null)
  const botSections = useHostBotSections({
    client: inputs.client,
    connected: inputs.connected,
    hostId: inputs.hostId,
    hostCapabilities: inputs.hostCapabilities,
    listings: bots,
    rows: displayWorktrees,
    collapsedGroups,
    repoHostIdByRepoId: state.repoHostIdByRepoId,
    search: state.search,
    showPaused: showPausedFor === state.search,
    lastVisited,
    lineageStores
  })
  const shownAll = useHostBotsShownAll(inputs.hostId)
  const { search } = state
  const showPausedBots = useCallback(() => setShowPausedFor(search), [search])
  // Left out before the list is planned, as the desktop's are, so counts and empty sections follow its rules.
  const listRows = useMemo(
    () =>
      botSections.listedIdentities.size === 0
        ? displayWorktrees
        : displayWorktrees.filter((row) =>
            isProjectListRow(row, botSections.listedIdentities, state.repoHostIdByRepoId)
          ),
    [displayWorktrees, botSections, state.repoHostIdByRepoId]
  )
  const base = useMachineSections(
    state,
    useBaseHostListSections({
      ...inputs,
      displayWorktrees: listRows,
      allHostRows: displayWorktrees,
      botListedIdentities: botSections.listedIdentities,
      lastVisited
    }),
    listRows
  )
  return useMemo(() => {
    const paused = botSections.pausedMatches
      ? { pausedBotMatches: botSections.pausedMatches, showPausedBots }
      : {}
    if (botSections.sections.length === 0) {
      return { ...base, ...paused }
    }
    // Only what the list draws is capped; the full section keeps its counts and statuses.
    const drawn = drawnHostBotSections(botSections, inputs.capBots, shownAll)
    return {
      ...base,
      ...paused,
      sections: [...drawn, ...base.sections],
      rawSections: [...botSections.sections, ...base.rawSections]
    }
  }, [base, botSections, showPausedBots, inputs.capBots, shownAll])
}

export type { HostListSections, HostListSectionsInputs }
