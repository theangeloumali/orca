import { useMemo, useSyncExternalStore } from 'react'
import { getWorktreeHostIdentity } from '#shared/worktree/host-qualified-identity'
import { unifiedSidebarView } from '#shared/settings/unified-sidebar-view'
import type { Tab } from '#shared/workspace-layout/tab-groups/tab-types'
import { useShallow } from '@/store/shallow'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { isListedCard } from '../../workspace-card/controller/is-listed-card'
import type { WorktreeCardController } from '../../workspace-card/controller/use-worktree-card-controller'
import type { SidebarThread } from '../thread-record'
import {
  earlierCardKey,
  subscribeCardTerminals,
  subscribeEarlierThreads,
  useUnifiedThreads,
  type CardThreads
} from './unified-threads-store'
import { useAgentListFold } from './use-agent-list-fold'
import { useIsUnnamedThread, useThreadHomeTabs } from './use-thread-home-tabs'

const paused = () => () => {}
const NONE: readonly SidebarThread[] = []
const noRows = () => NONE
const NO_TABS: readonly Tab[] = []

/** The rows a card draws under its agents, or null when it has none; always null while the Unified sidebar is off. */
export function useCardThreadRows(
  card: WorktreeCardController,
  { standalone = false } = {}
): CardThreads | null {
  const { worktree } = card
  const identity = getWorktreeHostIdentity(worktree)
  const { showTerminals, showClosedThreads } = useAppStoreKey(
    'settings',
    useShallow((settings) => {
      const view = unifiedSidebarView(settings)
      return {
        showTerminals: view?.plainTerminals === true,
        showClosedThreads: view?.closedThreads === true
      }
    })
  )
  const listed = isListedCard(card)
  const current =
    listed &&
    showClosedThreads &&
    !card.compactCards &&
    card.showInlineAgentList &&
    card.isActive &&
    card.activeSurfaceVariant === 'primary' &&
    // Its open threads look closed while the host is away.
    !card.isRuntimeDisconnected &&
    !card.isSshDisconnected
  const readTerminals = useShallow<void, readonly SidebarThread[]>(
    () => useUnifiedThreads.getState().terminalsByWorkspace.get(identity) ?? NONE
  )
  const readEarlier = useShallow<void, readonly SidebarThread[]>(
    () =>
      useUnifiedThreads.getState().earlier.get(earlierCardKey(identity, worktree.repoId)) ?? NONE
  )
  const homeTabs = useThreadHomeTabs(worktree, listed)
  const tabs = card.inlineAgentRows.length > 0 ? NO_TABS : homeTabs
  const unnamed = useIsUnnamedThread(worktree)
  const replacesTitle = tabs.length > 0 && unnamed && !card.titleRenaming && !card.shouldBeginRename
  // The tabs already include these.
  const readsTerminals = listed && showTerminals && tabs.length === 0
  const terminals = useSyncExternalStore(
    readsTerminals ? subscribeCardTerminals : paused,
    readsTerminals ? readTerminals : noRows
  )
  const earlier = useSyncExternalStore(
    current ? subscribeEarlierThreads : paused,
    current ? readEarlier : noRows
  )
  const hasRows = tabs.length > 0 || terminals.length > 0 || earlier.length > 0
  const { agents, folded } = useAgentListFold(card, hasRows && !standalone)
  return useMemo(
    () => (hasRows && !folded ? { terminals, tabs, replacesTitle, earlier, agents } : null),
    [hasRows, folded, terminals, tabs, replacesTitle, earlier, agents]
  )
}
