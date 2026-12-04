import React from 'react'
import { cn } from '@/lib/class-names'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { AgentStateIcon } from '@/components/agent-state-icon/AgentStateIcon'
import { agentIconStateForListStatus } from '@/components/agent-state-icon/agent-icon-states'
import {
  AgentProgressRing,
  formatAgentProgressPercent,
  type AgentProgressRingTone
} from '@/components/agent/status/AgentProgressRing'
import {
  StateIndicatorTooltip,
  type StateIndicatorTooltipSide
} from '@/components/agent/status/StateIndicatorTooltip'
import type { AgentListStatus } from '../../../../../shared/agent-status/presentation/agent-list-status'

// Shares the animated state icon across agent surfaces. Keep the agent identity icon separate.

export type AgentDotState = AgentListStatus

/** Return the accessible label shared by every visual agent-state marker. Pass the render's t
 *  where a memoized caller must follow a language switch. */
export function agentStateLabel(state: AgentDotState, t: Translate = translate): string {
  switch (state) {
    case 'working':
      return t('auto.components.AgentStateDot.working', 'Working')
    case 'monitoring':
      return t('auto.components.AgentStateDot.monitoring', 'Monitoring background tasks')
    case 'blocked':
      return t('auto.components.AgentStateDot.blocked', 'Blocked')
    case 'waiting':
      return t('auto.components.AgentStateDot.waiting', 'Waiting for input')
    case 'interrupted':
      return t('auto.components.AgentStateDot.interrupted', 'Interrupted')
    case 'failed':
      return t('auto.components.AgentStateDot.failed', 'Failed')
    case 'done':
      return t('auto.components.AgentStateDot.done', 'Done')
    case 'idle':
      return t('auto.components.AgentStateDot.idle', 'Idle')
    case 'unverifiable':
      return t('auto.components.AgentStateDot.unverifiable', 'No recent update')
    case 'unconfirmed':
      return t('auto.components.AgentStateDot.unconfirmed', 'Couldn’t confirm')
    case 'permission':
      return t('auto.components.AgentStateDot.permission', 'Needs attention')
  }
}

type Props = {
  state: AgentDotState
  size?: 'sm' | 'md'
  className?: string
  /** Overrides the hover tooltip; null suppresses it for an existing tooltip. */
  title?: string | null
  tooltipSide?: StateIndicatorTooltipSide
  /** Program-reported 0–100; live states then draw a filling ring instead of the state icon. */
  progress?: number
  /** Unread completion is spoken in the label only; the card's status lane owns the one unread dot. */
  unread?: boolean
  /** The agent's current tool; a waiting agent on a non-question tool is asking for permission. */
  toolName?: string
}

const ICON_SIZE = { sm: 12, md: 14 } as const

type ProgressRing = { tone: AgentProgressRingTone; percent: number }

// Finished rows’ last percentages must not imply work remains in flight.
function progressRing(state: AgentDotState, progress: number | undefined): ProgressRing | null {
  if (progress === undefined) {
    return null
  }
  if (state === 'working') {
    return { tone: 'working', percent: progress }
  }
  return state === 'waiting' || state === 'blocked' || state === 'permission'
    ? { tone: 'attention', percent: progress }
    : null
}

function withRingPercent(baseLabel: string, ring: ProgressRing | null): string {
  return ring ? `${baseLabel} · ${formatAgentProgressPercent(ring.percent)}` : baseLabel
}

/** A state's label, with the percentage only when AgentStateDot draws a progress ring for it. */
export function agentStateProgressLabel(
  state: AgentDotState,
  progress: number | undefined,
  baseLabel: string = agentStateLabel(state)
): string {
  return withRingPercent(baseLabel, progressRing(state, progress))
}

/** Render the compact state icon used by agent rows and terminal tabs; a progress ring replaces it. */
export const AgentStateDot = React.memo(function AgentStateDot({
  state,
  size = 'sm',
  className,
  title,
  tooltipSide,
  progress,
  unread,
  toolName
}: Props): React.JSX.Element {
  const t = useTranslate()
  const ring = progressRing(state, progress)
  const announceUnread = unread === true && state === 'done'
  // Pass t: React Compiler caches these on their inputs, so module translate() would keep the old language.
  const stateLabel = agentStateLabel(state, t)
  const label = announceUnread
    ? t('workspace.activity.unreadLabel', '{{status}} · Unread', {
        status: stateLabel
      })
    : withRingPercent(stateLabel, ring)
  const tooltipLabel = title === null ? null : (title ?? label)

  const indicator = ring ? (
    // Announce the label once on the progressbar itself.
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center',
        size === 'md' ? 'h-3 w-3' : 'h-2.5 w-2.5',
        className
      )}
    >
      <AgentProgressRing
        percent={ring.percent}
        tone={ring.tone}
        label={label}
        className={size === 'md' ? 'size-3' : 'size-2.5'}
      />
    </span>
  ) : (
    <AgentStateIcon
      state={agentIconStateForListStatus(state, { unread, toolName })}
      size={ICON_SIZE[size]}
      label={label}
      className={className}
    />
  )

  return (
    <StateIndicatorTooltip label={tooltipLabel} side={tooltipSide}>
      {indicator}
    </StateIndicatorTooltip>
  )
})
