import React from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { AgentStateDot, agentStateLabel } from '@/components/agent/status/AgentStateDot'
import { StateIndicatorTooltip } from '@/components/agent/status/StateIndicatorTooltip'
import { AgentStateIcon } from './AgentStateIcon'
import { agentIconStateForListStatus } from './agent-icon-states'

type AgentListStateDotProps = React.ComponentProps<typeof AgentStateDot>

const ICON_SIZE = { sm: 12, md: 14 } as const

/** AgentStateDot's props, drawn as the animated state icon; rows with a progress ring keep the ring. */
export const AgentListStateDot = React.memo(function AgentListStateDot(
  props: AgentListStateDotProps
): React.JSX.Element {
  const { state, size = 'sm', className, title, tooltipSide, progress, unread = false } = props
  const t = useTranslate()
  if (progress !== undefined) {
    return <AgentStateDot {...props} />
  }
  const baseLabel = agentStateLabel(state, t)
  const label =
    unread && state === 'done'
      ? t('workspace.activity.unreadLabel', '{{status}} · Unread', { status: baseLabel })
      : baseLabel
  return (
    <StateIndicatorTooltip label={title === null ? null : (title ?? label)} side={tooltipSide}>
      <AgentStateIcon
        state={agentIconStateForListStatus(state)}
        size={ICON_SIZE[size]}
        label={label}
        className={className}
      />
    </StateIndicatorTooltip>
  )
})
