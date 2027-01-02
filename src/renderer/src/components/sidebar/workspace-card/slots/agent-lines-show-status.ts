import type { WorktreeStatus } from '#shared/worktree/row-display/worktree-status-rollup'
import type { SlotLineSignal } from './worktree-card-slot-signal'

export function agentLinesShowStatus(
  status: WorktreeStatus,
  lines: readonly SlotLineSignal[]
): boolean {
  return lines.some(({ kind, monitoring }) => {
    switch (status) {
      case 'working':
        return kind === 'working' && !monitoring
      case 'monitoring':
        return kind === 'working'
      case 'permission':
        return kind === 'needs'
      case 'failed':
        return kind === 'failed'
      case 'done':
      case 'interrupted':
      case 'unconfirmed':
        return kind === 'unread' || kind === 'seen'
      case 'active':
      case 'inactive':
        return false
    }
  })
}
