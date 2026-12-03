import { useMemo } from 'react'
import type { ProjectOrderBy } from '../../../../src/shared/ui-chrome/ui-chrome-types'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import type { WorkspaceSectionRepo } from '../../worktree/repositories/workspace-filter-repos'
import type {
  Section,
  SectionRepo,
  Worktree
} from '../../worktree/workspace-list/workspace-list-types'
import type { WorktreeHostContextOf } from '../../worktree/row-presentation/worktree-host-context-labels'
import type { MobileLineageStores } from '../../worktree/agent-lineage/mobile-workspace-lineage'
import type { LastVisitedWorktreeOnHost } from '../../worktree/row-presentation/host-list-highlight'
import type { indexHiddenProjects } from '../../../../src/shared/project/catalog/hidden-projects'
import type { HostSidebarFeed } from '../sidebar-feed/use-host-sidebar-feed'
import type { HostScreenState } from '../use-host-screen-state'
import type { HostBotListing } from '../../bots/host-bot-sections'

export type HostListSectionsInputs = {
  client: RpcClient | null
  connected: boolean
  hostId: string | undefined
  /** Null in a build that lists without the feed. */
  feed: HostSidebarFeed | null
  displayWorktrees: Worktree[]
  hostContextOf: WorktreeHostContextOf
  /** The desktop's platform, which names its own host; never the phone's. */
  hostPlatform: NodeJS.Platform | null
  /** The host's own store identity (status.get), for parents on another machine. */
  hostInstallationId: string | undefined
  /** The paired host's capabilities, which say whether it relays a server's reads. */
  hostCapabilities: readonly string[]
  state: HostScreenState
  /** Each host's bots, which lead the list in place of their folder rows. */
  bots: readonly HostBotListing[]
  /** A phone's list caps its Bots section so workspaces start on screen one; a sidebar lists every bot. */
  capBots: boolean
  /** Incremented by pull-to-refresh so failed repo icons retry immediately. */
  refreshGeneration?: number
}

// What the list builders read beyond the screen's inputs: the rows the Bots sections take, and this phone's highlight.
export type BaseListInputs = HostListSectionsInputs & {
  /** The host's rows before the Bots sections took theirs. */
  allHostRows: readonly Worktree[]
  botListedIdentities: ReadonlySet<string>
  lastVisited: LastVisitedWorktreeOnHost | null
}

export type HostListSections = {
  sections: Section[]
  rawSections: Section[]
  uniqueRepos: WorkspaceSectionRepo[]
  hiddenProjects: ReturnType<typeof indexHiddenProjects>
  repoById: ReadonlyMap<string, SectionRepo>
  collapsedGroups: Set<string>
  projectOrderBy: ProjectOrderBy
  /** A search's paused bots the Bot options hide, when they are its only bot matches. */
  pausedBotMatches?: number
  /** Lists those paused bots for this search. */
  showPausedBots?: () => void
}

export function useCollapsedGroups(state: HostScreenState): Set<string> {
  return useMemo(() => new Set(state.view.collapsedGroups), [state.view.collapsedGroups])
}

/** The stores the host's list spans, by the identities the host checked. */
export function useLineageStores({
  hostInstallationId,
  state
}: Pick<HostListSectionsInputs, 'hostInstallationId' | 'state'>): MobileLineageStores {
  return useMemo(
    () => ({ ownInstallationId: hostInstallationId, servers: state.serverWorkspaces.hosts }),
    [hostInstallationId, state.serverWorkspaces.hosts]
  )
}
