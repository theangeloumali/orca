import { getSidebarProjectGroupingFromState } from '@/lib/workspace/sidebar-visibility/sidebar-project-grouping'
import { useAppStore } from '@/store'
import { makeStructuredChatTab, makeUnifiedTab } from '@/store/slices/tabs/tab-group.test-fixture'
import { makeTab } from '@/store/terminals/testing/terminal-tab.test-fixture'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import type { Repo } from '#shared/repository/repo-types'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import { getProjectHeaderRevealTarget } from '#shared/sidebar-list/sections/project-section-grouping'
import type { AgentActivityDisplayMode } from '#shared/ui-chrome/ui-chrome-types'
import { FIXTURE_REPO, makeWorktree } from '../../worktree-card-slot-fixture-seeds'

const AGENT_LEAF_ID = '00000000-0000-4000-8000-000000000000'
const BADGE_COLORS = ['#7c3aed', '#059669', '#0284c7', '#db2777', '#d97706', '#4f46e5']

type SessionSeed = {
  title: string
  agent?: Pick<AgentStatusEntry, 'state' | 'workingMode' | 'mainAgent'>
}

export type ProjectWorkspaceSeed = {
  name: string
  chats?: readonly SessionSeed[]
  terminals?: readonly SessionSeed[]
  asleep?: boolean
  unread?: boolean
}

export type ProjectSeed = {
  name: string
  workspaces: readonly ProjectWorkspaceSeed[]
  opened?: boolean
}

type OpenSessions = {
  id: string
  asleep?: boolean
  chats: readonly { id: string; title: string; asleep?: boolean }[]
  terminals: readonly { id: string; title: string; ptyIds?: readonly string[] }[]
}

export function openSessionFields(workspaces: readonly OpenSessions[]) {
  const terminals = workspaces.flatMap((workspace) => workspace.terminals)
  return {
    unifiedTabsByWorktree: Object.fromEntries(
      workspaces.map(({ id: worktreeId, chats, terminals }) => [
        worktreeId,
        [
          ...terminals.map(({ id, title }) =>
            makeUnifiedTab({ id, worktreeId, groupId: `${worktreeId}-group`, label: title })
          ),
          ...chats.map(({ id, title }) =>
            makeStructuredChatTab({ id: `tab-${id}`, entityId: id, worktreeId, label: title })
          )
        ]
      ])
    ),
    structuredChatSleptAtByPaneKey: Object.fromEntries(
      workspaces.flatMap(({ asleep: workspaceAsleep, chats }) =>
        chats.map(({ id, asleep = workspaceAsleep }) => [
          chatPaneKey(id),
          asleep ? Date.now() : null
        ])
      )
    ),
    tabsByWorktree: Object.fromEntries(
      workspaces.map(({ id: worktreeId, terminals }) => [
        worktreeId,
        terminals.map(({ id, title }) => makeTab({ id, worktreeId, title }))
      ])
    ),
    ptyIdsByTabId: Object.fromEntries(
      terminals.map(({ id, ptyIds = [`pty-${id}`] }) => [id, [...ptyIds]])
    )
  }
}

export const FAILED_TURN: SessionSeed['agent'] = {
  state: 'done',
  mainAgent: { state: 'done', outcome: 'failure', stateStartedAt: 0 }
}

export function untitledSessions(count = 0, agent?: SessionSeed['agent']): SessionSeed[] {
  return Array.from({ length: count }, (_, index) => ({
    title: `session ${index + 1}`,
    ...(index === 0 && agent ? { agent } : {})
  }))
}

export function seedProjects({
  projects,
  live = false,
  settings,
  agentLines
}: {
  projects: readonly ProjectSeed[]
  live?: boolean
  settings?: Partial<GlobalSettings>
  agentLines?: AgentActivityDisplayMode
}): void {
  const now = Date.now()
  const repos = projects.map(({ name }, index): Repo => ({
    ...FIXTURE_REPO,
    id: name,
    path: `/repo/${name}`,
    displayName: name,
    badgeColor: BADGE_COLORS[index % BADGE_COLORS.length]
  }))
  const workspaces = projects.flatMap((project) =>
    project.workspaces.map((workspace, index) => {
      const sessionId = (kind: string, { title }: SessionSeed) =>
        [project.name, workspace.name, kind, title].join('-').replaceAll(' ', '-')
      return {
        ...workspace,
        id: `${project.name}::/repo/${project.name}/${workspace.name}`,
        project: project.name,
        isMain: index === 0,
        chats: (workspace.chats ?? []).map((seed) => ({ ...seed, id: sessionId('chat', seed) })),
        terminals: (workspace.terminals ?? []).map((seed) => ({
          ...seed,
          id: sessionId('terminal', seed)
        }))
      }
    })
  )
  const statuses = workspaces.flatMap(({ id: worktreeId, chats, terminals }) =>
    [
      ...chats.map((chat) => ({ ...chat, paneKey: chatPaneKey(chat.id) })),
      ...terminals.map((terminal) => ({ ...terminal, paneKey: `${terminal.id}:${AGENT_LEAF_ID}` }))
    ].flatMap(({ agent, paneKey, title }) => {
      if (!agent) {
        return []
      }
      const entry: AgentStatusEntry = {
        ...agent,
        paneKey,
        worktreeId,
        prompt: title,
        agentType: 'claude',
        updatedAt: now,
        stateStartedAt: now,
        stateHistory: []
      }
      return [[paneKey, entry] as const]
    })
  )
  useAppStore.setState((state) => ({
    settings: { ...getDefaultSettings('/home/me'), ...settings },
    ...(agentLines ? { agentActivityDisplayMode: agentLines } : {}),
    groupBy: 'repo',
    showOnlyRunningTerminals: live,
    repos,
    worktreesByRepo: Object.fromEntries(
      projects.map(({ name }) => [
        name,
        workspaces
          .filter(({ project }) => project === name)
          .map((workspace) => ({
            ...makeWorktree({ id: workspace.id, name: workspace.name, agents: [] }, now),
            repoId: name,
            isMainWorktree: workspace.isMain,
            isUnread: workspace.unread === true
          }))
      ])
    ),
    ...openSessionFields(workspaces),
    agentStatusByPaneKey: state.agentStatusByPaneKey.replace(statuses),
    agentStatusEpoch: state.agentStatusEpoch + 1
  }))
  const grouping = getSidebarProjectGroupingFromState(useAppStore.getState())
  const repoById = new Map(repos.map((repo) => [repo.id, repo]))
  useAppStore.setState({
    collapsedGroups: new Set(
      projects
        .filter(({ opened }) => !opened)
        .map(({ name }) => getProjectHeaderRevealTarget(name, repoById, grouping).key)
    )
  })
}
