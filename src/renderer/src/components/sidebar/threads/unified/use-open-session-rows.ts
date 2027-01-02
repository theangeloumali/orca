import { useMemo } from 'react'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import {
  getWorktreeExecutionHostId,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import type { Tab } from '#shared/workspace-layout/tab-groups/tab-types'
import type { Worktree } from '#shared/worktree/types'
import {
  createLivePtyCheck,
  createOpenChatCheck,
  type TerminalHostState
} from '@/lib/workspace/sidebar-visibility/live-terminal-on-host'
import { useShallow } from '@/store/shallow'
import type { AppState } from '@/store/types'
import { useAppStoreEntry, useAppStoreFieldsWhen } from '@/store/use-app-store-keys'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import { isListedCard } from '../../workspace-card/controller/is-listed-card'
import type { WorktreeCardController } from '../../workspace-card/controller/use-worktree-card-controller'
import { isAmbiguousFolder, ownedTabs } from './plain-thread-homes'
import { useAgentListFold, type AgentListFold } from './use-agent-list-fold'
import { holdsPane, tabsInGroupOrder } from './use-thread-home-tabs'

const NO_TABS: readonly Tab[] = []
const NOTHING_OPEN = { isOpen: false, hasUnlisted: false }

const listsSessions = (card: WorktreeCardController): boolean =>
  card.showInlineAgentList && !card.compactCards

function selectOpenSessionTabs(
  state: Pick<
    AppState,
    | 'folderWorkspaces'
    | 'groupsByWorktree'
    | 'ptyIdsByTabId'
    | 'repos'
    | 'structuredChatSleptAtByPaneKey'
    | 'unifiedTabsByWorktree'
    | 'worktreesByRepo'
    | 'wslHostStatuses'
  >,
  worktree: Worktree,
  hostId: ExecutionHostId
): readonly Tab[] {
  const { id } = worktree
  const tabs = state.unifiedTabsByWorktree[id]
  if (!tabs?.length) {
    return NO_TABS
  }
  const hostState: TerminalHostState = {
    repos: state.repos,
    worktreesByRepo: selectWorktreesByRepo(state),
    wslHostStatuses: state.wslHostStatuses
  }
  const isLivePty = createLivePtyCheck(hostState, id, hostId)
  const isOpenChat = createOpenChatCheck(hostState, id, hostId)
  const isOpen = ({ contentType, entityId, executionHostId }: Tab): boolean =>
    contentType === 'terminal'
      ? (state.ptyIdsByTabId[entityId] ?? []).some(isLivePty)
      : contentType === 'agent-session' &&
        typeof state.structuredChatSleptAtByPaneKey[chatPaneKey(entityId)] !== 'number' &&
        isOpenChat(executionHostId ?? null)
  const owned = ownedTabs(tabs, worktree, isAmbiguousFolder(selectFolderWorkspaces(state), id))
  return tabsInGroupOrder(owned.filter(isOpen), state.groupsByWorktree[id])
}

function useOpenSessionTabs<Selected>(
  card: WorktreeCardController,
  select: (open: readonly Tab[], hasAgentLine: (tab: Tab) => boolean) => Selected,
  whenClosed: Selected
): Selected {
  const { worktree, repo, inlineAgentRows } = card
  const hostId = getWorktreeExecutionHostId(worktree, repo)
  const listed = listsSessions(card)
  const hasTabs = useAppStoreEntry(
    'unifiedTabsByWorktree',
    isListedCard(card) && (listed || card.showStatus) ? worktree.id : null,
    (tabs) => !!tabs?.length
  )
  const hasAgentLine = useMemo(
    () => holdsPane(listed ? inlineAgentRows.map(({ paneKey }) => paneKey) : []),
    [inlineAgentRows, listed]
  )
  return useAppStoreFieldsWhen(
    hasTabs,
    [
      'folderWorkspaces',
      'groupsByWorktree',
      'ptyIdsByTabId',
      'repos',
      'structuredChatSleptAtByPaneKey',
      'unifiedTabsByWorktree',
      'worktreesByRepo',
      'wslHostStatuses'
    ],
    useShallow((state) => select(selectOpenSessionTabs(state, worktree, hostId), hasAgentLine)),
    whenClosed
  )
}

export function useOpenSessionFold(card: WorktreeCardController): AgentListFold | null {
  const { isOpen, hasUnlisted } = useOpenSessionTabs(
    card,
    (open, hasAgentLine) => ({
      isOpen: open.length > 0,
      hasUnlisted: open.some((tab) => !hasAgentLine(tab))
    }),
    NOTHING_OPEN
  )
  const fold = useAgentListFold(card, isOpen)
  const { agents } = fold
  const folded = isOpen && (fold.folded || !listsSessions(card))
  const hasRows = folded || hasUnlisted
  return useMemo(() => (hasRows ? { agents, folded } : null), [hasRows, agents, folded])
}

export function useUnlistedSessionTabs(card: WorktreeCardController): readonly Tab[] {
  return useOpenSessionTabs(
    card,
    (open, hasAgentLine) => open.filter((tab) => !hasAgentLine(tab)),
    NO_TABS
  )
}
