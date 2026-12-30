import { parseExecutionHostId } from '../../execution-host/execution-host'
import type { SidebarFeedCatalog } from '../catalog/sidebar-feed-catalog'
import type { HostSectionRow } from '../hosts/host-section-rows'
import type { Row } from '../row-types'
import type { Worktree } from '../../worktree/types'
import { collectActiveRowKeys } from '../selection/active-workspace'
import type { SidebarFeedWindowExtras } from '../sidebar-feed-extras'
import type { SidebarFeedDomains } from './sidebar-feed-domains'
import {
  indexSidebarFeed,
  rankSidebarFeedDoneLane,
  rankSidebarFeedWorktrees
} from './sidebar-feed-index'
import { renderSidebarFeedRows } from './sidebar-feed-render-rows'
import type { FeedLineagePolicy } from './sidebar-feed-lineage-parents'
import { planSidebarFeedRows, type SidebarFeedView } from './plan-sidebar-feed-rows'

export { planSidebarFeedRows, type SidebarFeedView } from './plan-sidebar-feed-rows'
export { renderSidebarFeedRows } from './sidebar-feed-render-rows'

export type SidebarFeedRows = {
  visibleWorktrees: Worktree[]
  rows: Row[]
  sectionRows: HostSectionRow[]
  /** Row keys of every occurrence of the desktop's open workspace; a pinned duplicate shows twice. */
  activeRowKeys: ReadonlySet<string>
}

/** Build from published host inputs through shared filters/grouping without a clock; transient window overlays/cards stay outside. */
export function buildSidebarFeedRows(
  domains: SidebarFeedDomains,
  catalog: SidebarFeedCatalog,
  view: SidebarFeedView,
  extras: SidebarFeedWindowExtras & FeedLineagePolicy = {}
): SidebarFeedRows {
  const index = indexSidebarFeed(domains, catalog.repos, extras)
  const ranked = rankSidebarFeedWorktrees(index, view.sortBy)
  const planned = planSidebarFeedRows(domains, index, catalog, view, ranked, {
    ...extras,
    doneLaneOrder: rankSidebarFeedDoneLane(index, view)
  })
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
