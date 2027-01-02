import React from 'react'
import { cn } from '@/lib/class-names'
import { AgentStateIcon } from '@/components/agent-state-icon/AgentStateIcon'
import { agentIconStateForWorktreeStatus } from '@/components/agent-state-icon/agent-icon-states'
import {
  StateIndicatorTooltip,
  type StateIndicatorTooltipSide
} from '@/components/agent/status/StateIndicatorTooltip'
import { getWorktreeStatusLabel } from '@/lib/workspace/activity/worktree-status'
import type { WorktreeStatus } from '../../../../../../shared/worktree/row-display/worktree-status-rollup'

export type Status = WorktreeStatus

type StatusIndicatorProps = Omit<React.ComponentProps<'span'>, 'title'> & {
  status: Status
  showTooltip?: boolean
  tooltipSide?: StateIndicatorTooltipSide
  /** A finished workspace already read shows Idle; omitted, done stays Review. */
  unread?: boolean
  still?: boolean
}

const AGENT_STATUS_TOOLTIP_STATUSES = new Set<Status>([
  'working',
  'monitoring',
  'permission',
  'failed',
  'interrupted',
  'unconfirmed',
  'done'
])

const StatusIndicator = React.memo(function StatusIndicator({
  status,
  className,
  showTooltip = true,
  tooltipSide,
  unread,
  still = false,
  ...rest
}: StatusIndicatorProps) {
  const label = getWorktreeStatusLabel(status)
  const tooltipLabel = showTooltip && AGENT_STATUS_TOOLTIP_STATUSES.has(status) ? label : null

  return (
    <StateIndicatorTooltip label={tooltipLabel} side={tooltipSide}>
      {/* 12px icon fits the 12px box exactly, so nothing spills past it. */}
      <span
        className={cn('inline-flex h-3 w-3 shrink-0 items-center justify-center', className)}
        data-status-glyph-ink="question"
        {...rest}
      >
        <AgentStateIcon
          state={agentIconStateForWorktreeStatus(status, unread)}
          size={12}
          still={still || status === 'inactive'}
          label={showTooltip ? label : null}
        />
      </span>
    </StateIndicatorTooltip>
  )
})

export default StatusIndicator
