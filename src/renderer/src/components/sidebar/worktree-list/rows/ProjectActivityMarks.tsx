import React from 'react'
import { MessageSquare, SquareTerminal } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { AgentStateIcon } from '@/components/agent-state-icon/AgentStateIcon'
import StatusIndicator from '../../workspace-card/surface/StatusIndicator'
import { useProjectActivity, type HeaderWorkspaceScope } from './use-project-activity'
import type { WorktreeStatus } from '../../../../../../shared/worktree/row-display/worktree-status-rollup'

type ProjectRowTone = 'closed' | 'needs-you' | 'failed' | 'open'

function projectRowTone(status: WorktreeStatus): ProjectRowTone {
  if (status === 'inactive') {
    return 'closed'
  }
  if (status === 'permission') {
    return 'needs-you'
  }
  return status === 'failed' ? 'failed' : 'open'
}

function SessionCount({
  count,
  label,
  children
}: {
  count: number
  label: string
  children: React.ReactNode
}): React.JSX.Element | null {
  return count > 0 ? (
    <span role="img" aria-label={label} title={label} className="flex items-center gap-0.5">
      {children}
      {count}
    </span>
  ) : null
}

export function ProjectActivityMarks({
  id,
  scope
}: {
  id?: string
  scope: HeaderWorkspaceScope
}): React.JSX.Element {
  const t = useTranslate()
  const { chats, terminals, status } = useProjectActivity(scope)
  const tone = projectRowTone(status)
  return (
    <span
      id={id}
      data-project-activity={tone}
      className="ms-auto flex shrink-0 items-center gap-2 ps-1 text-xs font-medium leading-none tabular-nums"
    >
      <SessionCount
        count={chats}
        label={t('auto.components.sidebar.ProjectActivityMarks.openChats', '{{count}} open chats', {
          count: chats,
          defaultValue_one: '{{count}} open chat'
        })}
      >
        <MessageSquare className="size-3" aria-hidden />
      </SessionCount>
      <SessionCount
        count={terminals}
        label={t(
          'auto.components.sidebar.ProjectActivityMarks.openTerminals',
          '{{count}} open terminals',
          { count: terminals, defaultValue_one: '{{count}} open terminal' }
        )}
      >
        <SquareTerminal className="size-3" aria-hidden />
      </SessionCount>
      {tone === 'needs-you' ? (
        <AgentStateIcon
          state="question"
          size={12}
          label={t('auto.components.sidebar.ProjectActivityMarks.needsYou', 'Needs you')}
          className="text-agent-question!"
        />
      ) : tone !== 'closed' ? (
        <StatusIndicator status={status} tooltipSide="right" />
      ) : null}
    </span>
  )
}
