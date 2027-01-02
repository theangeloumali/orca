import { useState } from 'react'
import { Terminal } from 'lucide-react'
import { AgentTypeIcon } from '@/components/agent/icons/agent-type-icon'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { appStoreActions } from '@/store/actions'
import { getWorktreeHostIdentity } from '#shared/worktree/host-qualified-identity'
import type { WorktreeCardController } from '../../workspace-card/controller/use-worktree-card-controller'
import { WORKTREE_CONTEXT_MENU_SCOPE_ATTR } from '../../workspace-actions/context-menu/worktree-context-menu-policy'
import type { SidebarThread } from '../thread-record'
import { useStartPageFocused } from '../../use-start-page-focused'
import { useFrontThreadKey } from '../use-front-thread-key'
import { plainTerminalKey } from './plain-terminal-threads'
import { CardRowFrame, type CardRowLayout } from './CardRowFrame'
import { CardRowList, cardRowLayout, keepEventsFromCard } from './CardRowList'
import { CardTabRows } from './CardTabRows'
import { RowDoneButton } from './RowDoneButton'
import { ThreadHoverCard } from './ThreadHoverCard'
import { useThreadRowFacts } from './thread-row-facts'
import { ThreadRowTime } from './ThreadRowTime'
import { UnifiedThreadMenu } from './UnifiedThreadMenu'
import { useRememberedExpansion } from './use-remembered-expansion'
import {
  useUnifiedThreadActions,
  type CardThreads,
  type UnifiedThreadActions
} from './unified-threads-store'

const MAX_EARLIER = 10

/** A card's plain terminals and closed threads, on the same columns as its agent rows. */
export function CardThreadRows({
  card,
  rows: { terminals, tabs, earlier, agents },
  tight
}: {
  card: WorktreeCardController
  rows: CardThreads
  /** Nothing sits between the title and these rows or the agents above them. */
  tight: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const actions = useUnifiedThreadActions()
  const identity = getWorktreeHostIdentity(card.worktree)
  const [expanded, toggle] = useRememberedExpansion(`${identity}:earlier`)
  const startPageFocused = useStartPageFocused()
  const frontTerminal = useFrontThreadKey(
    terminals.length > 0 && !startPageFocused,
    plainTerminalKey
  )
  const layout = cardRowLayout(card)
  const tabRows = tabs.length ? (
    <div className={cn('flex flex-col', layout === 'compact' && 'ms-2')}>
      <CardTabRows card={card} tabs={tabs} />
    </div>
  ) : null
  if (!actions) {
    return (
      tabRows && (
        <div data-compact-agent-list={layout === 'compact' || undefined} {...keepEventsFromCard}>
          {tabRows}
        </div>
      )
    )
  }
  // This view has no Done list, so only the toast's Undo brings a thread back.
  const rowActions: UnifiedThreadActions = {
    ...actions,
    archive: (paneKey) => actions.archive(paneKey, { undoToast: true })
  }
  return (
    <CardRowList layout={layout} agents={agents} tight={tight}>
      {tabRows}
      {terminals.map((thread) => (
        <CardThreadRow
          key={thread.paneKey}
          layout={layout}
          thread={thread}
          actions={rowActions}
          selected={thread.paneKey === frontTerminal}
        />
      ))}
      {earlier.length ? (
        <CardRowFrame
          layout={layout}
          title={t('threads.earlier', '{{count}} earlier', { count: earlier.length })}
          expanded={expanded}
          onOpen={toggle}
        />
      ) : null}
      {expanded
        ? earlier
            .slice(0, MAX_EARLIER)
            .map((thread) => (
              <CardThreadRow
                key={thread.paneKey}
                layout={layout}
                thread={thread}
                actions={rowActions}
              />
            ))
        : null}
      {expanded && earlier.length > MAX_EARLIER ? (
        <CardRowFrame
          layout={layout}
          title={t('threads.moreInHistory', '{{count}} more in Session History', {
            count: earlier.length - MAX_EARLIER
          })}
          onOpen={() => appStoreActions.showAiVaultSearch()}
        />
      ) : null}
    </CardRowList>
  )
}

function CardThreadRow({
  layout,
  thread,
  actions,
  selected
}: {
  layout: CardRowLayout
  thread: SidebarThread
  actions: UnifiedThreadActions
  selected?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const title = thread.paneTitle.trim() || t('threads.untitled', 'New thread')
  const facts = useThreadRowFacts(thread, false, false)
  const [menuOpen, setMenuOpen] = useState(false)
  const closing = !!thread.saved?.pendingClose
  const time = <ThreadRowTime at={thread.latestTimestamp} layout={layout} highlighted={selected} />
  const row = (
    <CardRowFrame
      layout={layout}
      icon={
        thread.plainTerminal ? (
          <Terminal aria-hidden className="size-3.5" />
        ) : (
          <AgentTypeIcon agentType={thread.agentType} size={layout === 'compact' ? 13 : 14} />
        )
      }
      title={title}
      selected={selected}
      onOpen={() => actions.open(thread)}
      end={
        closing ? (
          time
        ) : (
          <RowDoneButton onArchive={() => actions.archive(thread.paneKey)} time={time} />
        )
      }
    />
  )
  return (
    <ThreadHoverCard thread={thread} facts={{ ...facts, title }} suppressed={menuOpen}>
      <div className="group/thread-hover min-w-0">
        <UnifiedThreadMenu
          thread={thread}
          actions={actions}
          doneDisabled={closing ? 'closing' : undefined}
          onOpenChange={setMenuOpen}
        >
          <div className="min-w-0" {...{ [WORKTREE_CONTEXT_MENU_SCOPE_ATTR]: 'thread' }}>
            {row}
          </div>
        </UnifiedThreadMenu>
      </div>
    </ThreadHoverCard>
  )
}
