import { useIsWorktreePickingSendTarget } from '../../workspace-card/activity/use-worktree-agent-send-targets'
import { useWorktreeAgentExpansionState } from '../../workspace-card/activity/worktree-card-agents-expansion-state'
import type { WorktreeCardController } from '../../workspace-card/controller/use-worktree-card-controller'
import type { CardThreads } from './unified-threads-store'

export type AgentListFold = Pick<CardThreads, 'agents'> & { folded: boolean }

export function useAgentListFold(card: WorktreeCardController, hasRows: boolean): AgentListFold {
  const { worktree } = card
  const drawsAgents =
    card.showInlineAgentList && !card.compactCards && card.inlineAgentRows.length > 0
  const canFold =
    hasRows &&
    drawsAgents &&
    card.agentActivityDisplayMode === 'compact' &&
    (card.newCardStyleV2 ||
      card.inlineAgentRows.filter((row) => row.lineage?.parentPaneKey === undefined).length > 1)
  const { compactRootListExpanded } = useWorktreeAgentExpansionState(
    worktree.id,
    worktree.hostId,
    canFold
  )
  const pickingSendTarget = useIsWorktreePickingSendTarget(worktree.id, canFold)
  const agents = !drawsAgents
    ? 'none'
    : canFold && !card.newCardStyleV2 && !pickingSendTarget
      ? 'panel'
      : 'list'
  return { agents, folded: canFold && !pickingSendTarget && !compactRootListExpanded }
}
