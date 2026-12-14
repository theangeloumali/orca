import { parseExecutionHostId } from '../../execution-host/execution-host'
import { collectActiveRowKeys } from '../selection/active-workspace'
import type { SidebarFeedWindowExtras } from '../sidebar-feed-extras'
import type { SidebarFeedDomains } from './sidebar-feed-domains'
import { indexSidebarFeed, rankSidebarFeedWorktrees } from './sidebar-feed-index'
import { renderSidebarFeedRows } from './sidebar-feed-render-rows'
export { renderSidebarFeedRows } from './sidebar-feed-render-rows'
import type { FeedLineagePolicy } from './sidebar-feed-lineage-parents'
import {
  planSidebarFeedRows,
  type SidebarFeedCatalog,
  type SidebarFeedRows,
  type SidebarFeedView
} from './plan-sidebar-feed-rows'

export {
  planSidebarFeedRows,
  type SidebarFeedCatalog,
  type SidebarFeedPlan,
  type SidebarFeedRows,
  type SidebarFeedView
} from './plan-sidebar-feed-rows'

/** Build from published host inputs through shared filters/grouping without a clock; transient window overlays/cards stay outside. */
export function buildSidebarFeedRows(
  domains: SidebarFeedDomains,
  catalog: SidebarFeedCatalog,
  view: SidebarFeedView,
  extras: SidebarFeedWindowExtras & FeedLineagePolicy = {}
): SidebarFeedRows {
  const index = indexSidebarFeed(domains, catalog.repos, extras)
  const ranked = rankSidebarFeedWorktrees(index, view.sortBy)
  const planned = planSidebarFeedRows(domains, index, catalog, view, ranked, extras)
  const { rows, sectionRows } = renderSidebarFeedRows(planned, view, view.collapsedGroups)
  const active = {
    worktreeId: domains.desktop?.desktopActive.worktreeId ?? null,
    hostId: parseExecutionHostId(domains.desktop?.desktopActive.hostId)?.id ?? null
  }
  return {
    visibleWorktrees: planned.visibleWorktrees,
    rows,
    sectionRows,
    activeRowKeys: collectActiveRowKeys(sectionRows, active)
  }
}
