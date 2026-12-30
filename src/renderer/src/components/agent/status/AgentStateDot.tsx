import React from 'react'
import { cn } from '@/lib/class-names'
import { agentStateLabel } from '@/lib/agent-status/presentation/agent-state-label'
import { useTranslate } from '@/i18n/use-translate'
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

const SIZES = {
  sm: { ringClass: 'size-2.5', iconPx: 12 },
  md: { ringClass: 'size-3', iconPx: 14 },
  lg: { ringClass: 'size-3.5', iconPx: 16 }
}

type Props = {
  state: AgentDotState
  size?: keyof typeof SIZES
  className?: string
  /** Overrides the hover tooltip; null suppresses it for an existing tooltip. */
  title?: string | null
  tooltipSide?: StateIndicatorTooltipSide
  /** Program-reported 0–100; live states then draw a filling ring instead of the state icon. */
  progress?: number
  unread?: boolean
  /** The agent's current tool; a waiting agent on a non-question tool is asking for permission. */
  toolName?: string
}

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
  const { ringClass, iconPx } = SIZES[size]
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
    <span className={cn('inline-flex shrink-0 items-center justify-center', ringClass, className)}>
      <AgentProgressRing
        percent={ring.percent}
        tone={ring.tone}
        label={label}
        className={ringClass}
      />
    </span>
  ) : (
    <AgentStateIcon
      state={agentIconStateForListStatus(state, { unread, toolName })}
      size={iconPx}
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
