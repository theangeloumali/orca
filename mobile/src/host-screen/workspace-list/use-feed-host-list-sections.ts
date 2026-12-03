import { useMemo } from 'react'
import { buildSidebarFeedRows } from '../../../../src/shared/sidebar-list/feed/sidebar-feed-rows'
import { buildFilterRepos } from '../../worktree/repositories/workspace-filter-repos'
import type { WorkspaceSectionRepo } from '../../worktree/repositories/workspace-filter-repos'
import type {
  Section,
  SectionRepo,
  Worktree
} from '../../worktree/workspace-list/workspace-list-types'
import { buildSidebarFeedCatalog } from '../../../../src/shared/sidebar-list/catalog/sidebar-feed-catalog'
import { buildHostFeedView, useHostFeedRepoMap } from '../sidebar-feed/host-sidebar-feed-inputs'
import {
  buildHostFeedSections,
  buildPreFeedSections
} from '../sidebar-feed/host-sidebar-feed-sections'
import { useHostRepoIconDataUrls } from '../catalog/use-host-repo-icon-data-urls'
import { indexHiddenProjects } from '../../../../src/shared/project/catalog/hidden-projects'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../src/shared/execution-host/execution-host'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import {
  useCollapsedGroups,
  type BaseListInputs,
  type HostListSections
} from './host-list-sections-shared'

function useFilterRepos(
  catalogRepos: readonly SectionRepo[],
  displayWorktrees: Worktree[]
): WorkspaceSectionRepo[] {
  const t = useMobileTranslation()
  return useMemo(
    () => buildFilterRepos(catalogRepos, displayWorktrees, t),
    [catalogRepos, displayWorktrees, t]
  )
}

const NO_SECTIONS: Section[] = []
const PHONE_FEED_LINEAGE = { acceptLegacyLineage: true }

export function useFeedHostListSections({
  client,
  feed,
  displayWorktrees,
  hostContextOf,
  hostPlatform,
  state,
  botListedIdentities,
  lastVisited,
  refreshGeneration
}: BaseListInputs): HostListSections {
  const collapsedGroups = useCollapsedGroups(state)
  const domains = feed?.kind === 'ready' ? feed.domains : null
  // The catalog installed with the rows; a desktop that predates it answers mobileRelay.projectSections.
  const served = domains?.projectCatalog ?? state.servedProjectSections
  const uniqueRepos = useFilterRepos(served?.repos ?? state.desktopRepos, displayWorktrees)
  const projectOrderBy = state.view.projectOrderBy ?? served?.projectOrderBy ?? 'manual'
  const catalog = useMemo(
    () => buildSidebarFeedCatalog(served, state.desktopRepos, state.hostProjectGroups),
    [served, state.desktopRepos, state.hostProjectGroups]
  )
  const view = useMemo(
    () =>
      buildHostFeedView({
        view: state.view,
        projectOrderBy,
        desktop: domains?.desktop ?? null,
        hostPlatform
      }),
    [state.view, projectOrderBy, domains, hostPlatform]
  )
  const built = useMemo(
    // The phone keeps nesting by an older server's edges without instance ids, as it always has.
    () =>
      domains
        ? buildSidebarFeedRows(domains, catalog, view, {
            ...PHONE_FEED_LINEAGE,
            botListedWorktreeIdentities: botListedIdentities
          })
        : null,
    [domains, catalog, view, botListedIdentities]
  )
  // Fall back only after an unreadable feed; before the first read, wait or retain the installed feed to avoid flashing a different list shape.
  const preFeed = feed?.kind === 'reopen'
  const catalogHostId = preFeed ? LOCAL_EXECUTION_HOST_ID : view.defaultHostId
  const hiddenProjects = indexHiddenProjects(catalog.repos, catalogHostId)
  const sections = useMemo(
    () =>
      built
        ? buildHostFeedSections({
            rows: built.sectionRows,
            lastVisited,
            liveRows: displayWorktrees,
            hostContextOf,
            repoHostIdByRepoId: state.repoHostIdByRepoId,
            search: state.search
          })
        : preFeed
          ? buildPreFeedSections({
              rows: displayWorktrees,
              hostContextOf,
              view: state.view,
              search: state.search,
              repoHostIdByRepoId: state.repoHostIdByRepoId,
              lastVisited,
              hiddenProjects
            })
          : NO_SECTIONS,
    [
      built,
      preFeed,
      hiddenProjects,
      displayWorktrees,
      hostContextOf,
      state.view,
      state.repoHostIdByRepoId,
      state.search,
      lastVisited
    ]
  )

  const iconIds = useMemo(() => [...new Set(domains?.repoIcons.values() ?? [])], [domains])
  const iconDataUrls = useHostRepoIconDataUrls(client, iconIds, refreshGeneration)
  const repoById = useHostFeedRepoMap(
    served?.repos ?? state.desktopRepos,
    state.desktopRepos,
    domains?.repoIcons,
    iconDataUrls
  )

  return useMemo(
    () => ({
      sections,
      rawSections: sections,
      uniqueRepos,
      repoById,
      collapsedGroups,
      projectOrderBy,
      hiddenProjects
    }),
    [sections, uniqueRepos, repoById, collapsedGroups, projectOrderBy, hiddenProjects]
  )
}
