import { useRef } from 'react'
import { ConfirmationDialogProvider } from '@/components/dismiss/confirmation/confirmation-dialog'
import type { VirtualizedScrollAnchor } from '@/lib/list-interaction/virtualized-scrolling/useVirtualizedScrollAnchor'
import { getSidebarProjectGroupingFromState } from '@/lib/workspace/sidebar-visibility/sidebar-project-grouping'
import { useAppStore } from '@/store'
import { makeStructuredChatTab } from '@/store/slices/tabs/tab-group.test-fixture'
import { makeTab } from '@/store/terminals/testing/terminal-tab.test-fixture'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import type { Repo } from '#shared/repository/repo-types'
import { getProjectHeaderRevealTarget } from '#shared/sidebar-list/sections/project-section-grouping'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { stubBots } from '../../../../component-fixtures/fixture-bots'
import { FIXTURE_REPO, makeWorktree } from '../../worktree-card-slot-fixture-seeds'
import WorktreeList from '../listing/WorktreeList'
import { WorktreeListShortcutKeyboard } from '../navigation/WorktreeListShortcutKeyboard'

type ProjectSeed = {
  name: string
  chats?: number
  terminals?: number
  agent?: Pick<AgentStatusEntry, 'state' | 'workingMode' | 'mainAgent'>
  asleep?: boolean
}

const PROJECTS: readonly ProjectSeed[] = [
  { name: 'atlas-web', terminals: 1, agent: { state: 'working' } },
  { name: 'billing-service' },
  { name: 'design-tokens', terminals: 2 },
  {
    name: 'email-worker',
    chats: 1,
    agent: {
      state: 'done',
      mainAgent: { state: 'done', outcome: 'failure', stateStartedAt: 0 }
    }
  },
  { name: 'field-notes', chats: 1, terminals: 1, agent: { state: 'waiting' } },
  { name: 'game-server', chats: 12, terminals: 2, agent: { state: 'working' } },
  { name: 'infra-scripts', chats: 1, agent: { state: 'working', workingMode: 'monitoring' } },
  { name: 'marketing-and-community-website', chats: 2 },
  { name: 'old-experiments', chats: 1, asleep: true },
  { name: 'style-guide' }
]
const BADGE_COLORS = ['#7c3aed', '#059669', '#0284c7', '#db2777', '#d97706', '#4f46e5']

function seedProjects(live: boolean): void {
  const now = Date.now()
  const repos = PROJECTS.map((project, index): Repo => ({
    ...FIXTURE_REPO,
    id: project.name,
    path: `/repo/${project.name}`,
    displayName: project.name,
    badgeColor: BADGE_COLORS[index % BADGE_COLORS.length]
  }))
  const workspaceIdOf = (project: ProjectSeed) => `${project.name}::/repo/${project.name}`
  const entriesOf = <Value,>(valueOf: (project: ProjectSeed) => Value) =>
    Object.fromEntries(PROJECTS.map((project) => [workspaceIdOf(project), valueOf(project)]))
  const chatIdOf = (project: ProjectSeed, index: number) => `${project.name}-chat-${index}`
  const range = (length = 0) => Array.from({ length }, (_, index) => index)
  const terminalIdOf = (project: ProjectSeed, index: number) => `${project.name}-terminal-${index}`
  const statuses = PROJECTS.flatMap((project) => {
    if (!project.agent) {
      return []
    }
    const paneKey = project.chats
      ? chatPaneKey(chatIdOf(project, 0))
      : `${terminalIdOf(project, 0)}:00000000-0000-4000-8000-000000000000`
    const entry: AgentStatusEntry = {
      ...project.agent,
      paneKey,
      worktreeId: workspaceIdOf(project),
      prompt: '',
      agentType: 'claude',
      updatedAt: now,
      stateStartedAt: now,
      stateHistory: []
    }
    return [[paneKey, entry] as const]
  })
  useAppStore.setState((state) => ({
    settings: getDefaultSettings('/home/me'),
    groupBy: 'repo',
    showOnlyRunningTerminals: live,
    repos,
    worktreesByRepo: Object.fromEntries(
      PROJECTS.map((project) => [
        project.name,
        [
          {
            ...makeWorktree({ id: workspaceIdOf(project), name: 'main', agents: [] }, now),
            repoId: project.name,
            isMainWorktree: true
          }
        ]
      ])
    ),
    unifiedTabsByWorktree: entriesOf((project) =>
      range(project.chats).map((index) =>
        makeStructuredChatTab({
          id: `tab-${chatIdOf(project, index)}`,
          entityId: chatIdOf(project, index),
          worktreeId: workspaceIdOf(project)
        })
      )
    ),
    structuredChatSleptAtByPaneKey: Object.fromEntries(
      PROJECTS.flatMap((project) =>
        range(project.chats).map((index) => [
          chatPaneKey(chatIdOf(project, index)),
          project.asleep ? now : null
        ])
      )
    ),
    tabsByWorktree: entriesOf((project) =>
      range(project.terminals).map((index) =>
        makeTab({ id: terminalIdOf(project, index), worktreeId: workspaceIdOf(project) })
      )
    ),
    ptyIdsByTabId: Object.fromEntries(
      PROJECTS.flatMap((project) =>
        range(project.terminals).map((index) => [
          terminalIdOf(project, index),
          [`pty-${terminalIdOf(project, index)}`]
        ])
      )
    ),
    agentStatusByPaneKey: state.agentStatusByPaneKey.replace(statuses),
    agentStatusEpoch: state.agentStatusEpoch + 1
  }))
  const grouping = getSidebarProjectGroupingFromState(useAppStore.getState())
  const repoById = new Map(repos.map((repo) => [repo.id, repo]))
  useAppStore.setState({
    collapsedGroups: new Set(
      repos.map((repo) => getProjectHeaderRevealTarget(repo.id, repoById, grouping).key)
    )
  })
}

function ProjectList(): React.JSX.Element {
  const scrollOffsetRef = useRef(0)
  const scrollAnchorRef = useRef<VirtualizedScrollAnchor | null>(null)
  return (
    <div className="flex h-96 flex-col bg-worktree-sidebar text-worktree-sidebar-foreground">
      <WorktreeList visible scrollOffsetRef={scrollOffsetRef} scrollAnchorRef={scrollAnchorRef} />
    </div>
  )
}

function projectRows({ width = 300, live = false }: { width?: number; live?: boolean } = {}) {
  return defineFixture({
    width,
    setup: () => {
      stubBots([])
      seedProjects(live)
    },
    render: () => (
      <ConfirmationDialogProvider>
        <WorktreeListShortcutKeyboard>
          <ProjectList />
        </WorktreeListShortcutKeyboard>
      </ConfirmationDialogProvider>
    ),
    interact: async (frame) => {
      for (let tries = 0; tries < 400 && !frame.querySelector('.project-header-row'); tries += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 50))
      }
    }
  })
}

export const everyState = projectRows()
export const narrow = projectRows({ width: 220 })
export const phoneWidth = projectRows({ width: 375 })
export const liveOnly = projectRows({ live: true })
