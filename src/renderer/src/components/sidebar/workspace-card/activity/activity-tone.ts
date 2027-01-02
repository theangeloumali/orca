import type { WorktreeStatus } from '#shared/worktree/row-display/worktree-status-rollup'

type ActivityTone = 'open' | 'working' | 'failed' | 'needs-you'

const TONE_BY_STATUS: Partial<Record<WorktreeStatus, ActivityTone>> = {
  permission: 'needs-you',
  failed: 'failed',
  working: 'working',
  monitoring: 'working',
  active: 'open'
}

export const activityTone = (status: WorktreeStatus): ActivityTone | undefined =>
  TONE_BY_STATUS[status]
