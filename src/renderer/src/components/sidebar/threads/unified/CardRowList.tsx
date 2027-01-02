import type { ReactNode } from 'react'
import { cn } from '@/lib/class-names'
import type { WorktreeCardController } from '../../workspace-card/controller/use-worktree-card-controller'
import type { CardRowLayout } from './CardRowFrame'
import { rowControlGuards } from './RowHoverControls'
import type { CardThreads } from './unified-threads-store'

export const keepEventsFromCard = {
  ...rowControlGuards,
  onDoubleClick: rowControlGuards.onMouseDown
}

export function cardRowLayout(
  card: Pick<WorktreeCardController, 'agentActivityDisplayMode' | 'compactCards'>
): CardRowLayout {
  return card.agentActivityDisplayMode === 'compact' || card.compactCards ? 'compact' : 'full'
}

export function CardRowList({
  layout,
  agents,
  tight,
  children
}: Pick<CardThreads, 'agents'> & {
  layout: CardRowLayout
  tight: boolean
  children: ReactNode
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex flex-col',
        layout === 'compact' && 'gap-0.5',
        (agents === 'list' || (agents === 'none' && tight)) && '-mt-1',
        agents === 'panel' && '-mt-1.5 px-0.5'
      )}
      data-compact-agent-list={layout === 'compact' || undefined}
      {...keepEventsFromCard}
    >
      {children}
    </div>
  )
}
