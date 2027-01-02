import { arrayMove } from '@dnd-kit/sortable'
import { appStoreActions } from '@/store/actions'

type AgentMoves = { up?: () => void; down?: () => void }

export function moveAgentInCard(agentRow: HTMLElement): AgentMoves | null {
  const sortable = agentRow.closest<HTMLElement>('[data-sortable-agent]')
  const isSubAgent = agentRow.closest('.worktree-agent-lineage-children') !== null
  if (!sortable?.parentElement || isSubAgent) {
    return null
  }
  const paneKeys = [...sortable.parentElement.children].flatMap((sibling) =>
    sibling instanceof HTMLElement && sibling.dataset.sortableAgent
      ? [sibling.dataset.sortableAgent]
      : []
  )
  const index = paneKeys.indexOf(sortable.dataset.sortableAgent ?? '')
  const moveTo = (target: number) => () =>
    appStoreActions.setAgentOrder(arrayMove(paneKeys, index, target))
  return {
    up: index > 0 ? moveTo(index - 1) : undefined,
    down: index < paneKeys.length - 1 ? moveTo(index + 1) : undefined
  }
}
