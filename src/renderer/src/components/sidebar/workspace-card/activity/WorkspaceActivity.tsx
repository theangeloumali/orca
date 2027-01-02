import { useMemo } from 'react'
import { getWorktreeExecutionHostId } from '#shared/execution-host/execution-host'
import { OpenSessionCounts } from '../../worktree-list/rows/OpenSessionCounts'
import {
  useOpenSessionCounts,
  useProjectActivity,
  type HeaderWorkspaceScope
} from '../../worktree-list/rows/use-project-activity'
import type { WorktreeCardController } from '../controller/use-worktree-card-controller'
import { activityTone } from './activity-tone'

type WorkspaceActivityProps = { card: Pick<WorktreeCardController, 'worktree' | 'repo'> }

function useWorkspaceScope({
  worktree,
  repo
}: WorkspaceActivityProps['card']): HeaderWorkspaceScope {
  const hostId = getWorktreeExecutionHostId(worktree, repo)
  return useMemo(() => new Map([[hostId, [worktree.id]]]), [hostId, worktree.id])
}

export function WorkspaceActivityTone({ card }: WorkspaceActivityProps): React.JSX.Element {
  const { status } = useProjectActivity(useWorkspaceScope(card))
  return <span hidden data-activity-tone={activityTone(status)} />
}

export function WorkspaceSessionCounts({ card }: WorkspaceActivityProps): React.JSX.Element {
  const { chats, terminals } = useOpenSessionCounts(useWorkspaceScope(card))
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-3xs leading-none text-muted-foreground tabular-nums">
      <OpenSessionCounts chats={chats} terminals={terminals} />
    </span>
  )
}
