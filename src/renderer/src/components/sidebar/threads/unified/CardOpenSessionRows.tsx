import { ChevronDown, MessageSquare } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { getWorktreeHostIdentity } from '#shared/worktree/host-qualified-identity'
import type { WorktreeCardController } from '../../workspace-card/controller/use-worktree-card-controller'
import { CardRowFrame } from './CardRowFrame'
import { CardRowList, cardRowLayout } from './CardRowList'
import { CardTabRows } from './CardTabRows'
import type { AgentListFold } from './use-agent-list-fold'
import { useUnlistedSessionTabs } from './use-open-session-rows'
import { useRememberedExpansion } from './use-remembered-expansion'

const MAX_NAMED_TERMINALS = 3

export function CardOpenSessionRows({
  card,
  agents,
  tight
}: {
  card: WorktreeCardController
  agents: AgentListFold['agents']
  tight: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const tabs = useUnlistedSessionTabs(card)
  const terminals = tabs.filter(({ contentType }) => contentType === 'terminal')
  const chats = tabs.filter(({ contentType }) => contentType !== 'terminal')
  const identity = getWorktreeHostIdentity(card.worktree)
  const [showsAllTerminals, toggleTerminals] = useRememberedExpansion(`${identity}:terminals`)
  const [showsChats, toggleChats] = useRememberedExpansion(`${identity}:chats`)
  const layout = cardRowLayout(card)
  const moreTerminals = terminals.slice(MAX_NAMED_TERMINALS)
  return (
    <CardRowList layout={layout} agents={agents} tight={tight}>
      <CardTabRows card={card} tabs={terminals.slice(0, MAX_NAMED_TERMINALS)} layout={layout} />
      {moreTerminals.length > 0 ? (
        <CardRowFrame
          layout={layout}
          icon={
            <ChevronDown
              className={cn(
                'size-full transition-transform motion-reduce:transition-none',
                !showsAllTerminals && '-rotate-90'
              )}
            />
          }
          title={t(
            'auto.components.sidebar.CardOpenSessionRows.moreTerminals',
            '{{count}} more terminals',
            { count: moreTerminals.length, defaultValue_one: '{{count}} more terminal' }
          )}
          expanded={showsAllTerminals}
          onOpen={toggleTerminals}
        />
      ) : null}
      {showsAllTerminals ? <CardTabRows card={card} tabs={moreTerminals} layout={layout} /> : null}
      {chats.length > 0 ? (
        <CardRowFrame
          layout={layout}
          icon={<MessageSquare className="size-full" />}
          title={t(
            'auto.components.sidebar.CardOpenSessionRows.restingChats',
            '{{count}} resting chats',
            { count: chats.length, defaultValue_one: '{{count}} resting chat' }
          )}
          expanded={showsChats}
          onOpen={toggleChats}
        />
      ) : null}
      {showsChats ? <CardTabRows card={card} tabs={chats} layout={layout} /> : null}
    </CardRowList>
  )
}
