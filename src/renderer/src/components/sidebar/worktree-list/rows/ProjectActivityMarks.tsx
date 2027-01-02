import React from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { AgentStateIcon } from '@/components/agent-state-icon/AgentStateIcon'
import { activityTone } from '../../workspace-card/activity/activity-tone'
import StatusIndicator from '../../workspace-card/surface/StatusIndicator'
import { OpenSessionCounts } from './OpenSessionCounts'
import { useProjectActivity, type HeaderWorkspaceScope } from './use-project-activity'

export function ProjectActivityMarks({
  id,
  scope,
  still = false
}: {
  id?: string
  scope: HeaderWorkspaceScope
  still?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const { chats, terminals, status } = useProjectActivity(scope)
  const tone = activityTone(status)
  return (
    <span
      id={id}
      data-activity-tone={tone}
      className="ms-auto flex shrink-0 items-center gap-2 ps-1 text-xs font-medium leading-none tabular-nums"
    >
      <OpenSessionCounts chats={chats} terminals={terminals} />
      {tone === 'needs-you' ? (
        <AgentStateIcon
          state="question"
          size={12}
          still={still}
          label={t('auto.components.sidebar.ProjectActivityMarks.needsYou', 'Needs you')}
        />
      ) : tone && tone !== 'open' ? (
        <StatusIndicator status={status} still={still} tooltipSide="right" />
      ) : null}
    </span>
  )
}
