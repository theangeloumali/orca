import { render, type RenderResult } from '@testing-library/react'
import { ConfirmationDialogProvider } from '@/components/dismiss/confirmation/confirmation-dialog'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAppStore } from '@/store'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import type { AgentActivityDisplayMode } from '#shared/ui-chrome/ui-chrome-types'
import { FIXTURE_REPO, makeWorktree } from '../../worktree-card-slot-fixture-seeds'
import { openSessionFields } from '../../worktree-list/rows/project-rows.test-fixture'
import WorktreeCard from '../surface/WorktreeCard'
import type { WorktreeCardProps } from '../controller/worktree-card-model'

const LEAF_ID = '00000000-0000-4000-8000-000000000000'
export const OPEN_SESSION_WORKSPACE = makeWorktree({ id: 'wt-open', name: 'open', agents: [] }, 0)

export const CARD_STYLES: readonly (readonly [style: string, settings: Partial<GlobalSettings>])[] =
  [
    ['Classic', { experimentalNewWorktreeCardStyle: false }],
    ['PR focused', { experimentalWorktreeCardV2: false }],
    ['Minimal', { experimentalWorktreeCardV2: true }]
  ]

export type OpenSessionSeed = {
  terminals?: readonly {
    name: string
    agent?: AgentStatusEntry['state']
    paneId?: string
    ptyIds?: string[]
  }[]
  chats?: readonly { name: string; agent?: AgentStatusEntry['state']; asleep?: boolean }[]
  settings?: Partial<GlobalSettings>
  agentLines?: AgentActivityDisplayMode
}

export function seedOpenSessions({
  terminals = [],
  chats = [],
  settings,
  agentLines = 'full'
}: OpenSessionSeed): void {
  const now = Date.now()
  const worktreeId = OPEN_SESSION_WORKSPACE.id
  const statusOf = (paneKey: string, state: AgentStatusEntry['state']): AgentStatusEntry => ({
    paneKey,
    worktreeId,
    state,
    prompt: '',
    agentType: 'claude',
    updatedAt: now,
    stateStartedAt: now,
    stateHistory: []
  })
  const statuses = [
    ...terminals.map(({ name, agent, paneId = LEAF_ID }) => [`${name}:${paneId}`, agent] as const),
    ...chats.map(({ name, agent }) => [chatPaneKey(name), agent] as const)
  ].flatMap(([paneKey, state]) => (state ? [[paneKey, statusOf(paneKey, state)] as const] : []))
  useAppStore.setState((state) => ({
    settings: {
      ...getDefaultSettings('/home/me'),
      experimentalNewWorktreeCardStyle: true,
      ...settings
    },
    agentActivityDisplayMode: agentLines,
    repos: [FIXTURE_REPO],
    worktreesByRepo: { [FIXTURE_REPO.id]: [OPEN_SESSION_WORKSPACE] },
    ...openSessionFields([
      {
        id: worktreeId,
        terminals: terminals.map(({ name, ptyIds }) => ({ id: name, title: name, ptyIds })),
        chats: chats.map(({ name, asleep }) => ({ id: name, title: name, asleep }))
      }
    ]),
    agentStatusByPaneKey: state.agentStatusByPaneKey.replace(statuses),
    agentStatusEpoch: state.agentStatusEpoch + 1
  }))
}

export function renderOpenSessionCard(props: Partial<WorktreeCardProps> = {}): RenderResult {
  return render(
    <ConfirmationDialogProvider>
      <TooltipProvider>
        <WorktreeCard
          worktree={OPEN_SESSION_WORKSPACE}
          repo={FIXTURE_REPO}
          isActive={false}
          nativeDragEnabled={false}
          {...props}
        />
      </TooltipProvider>
    </ConfirmationDialogProvider>
  )
}
