// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import { makeLayout, makeTab } from '@/store/terminals/testing/terminal-tab.test-fixture'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import {
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import { composeWorktreeId } from '#shared/worktree/id'
import { toRemoteRuntimePtyId } from '#shared/remote-runtime/remote-runtime-pty-id'
import type { WslHostConnectionState } from '#shared/remote-runtime/wsl-hosts/wsl-host-types'
import { toAppSshPtyId } from '#shared/remote-runtime/ssh/ssh-pty-id'
import type { Repo } from '#shared/repository/repo-types'
import { repo, worktree } from '../grouping/worktree-list-groups-test-fixtures'
import { makeStructuredChatTab } from '@/store/slices/tabs/tab-group.test-fixture'
import { chatPaneKey } from '#shared/agent-session/view/structured-agent-session-projection'
import type { WorktreeStatus } from '#shared/worktree/row-display/worktree-status-rollup'
import {
  countOpenSessions,
  getHeaderWorkspaceScope,
  strongestProjectStatus,
  useProjectActivity
} from './use-project-activity'

const NOW = 1_000_000
const LEAF_ID = '11111111-1111-4111-8111-111111111111'
const remoteRepo: Repo = {
  ...repo,
  id: 'repo-gpu',
  connectionId: 'gpu-vm',
  executionHostId: 'ssh:gpu-vm'
}
const shared = { ...worktree, id: 'wt-shared' }
const twinWorkspaces = {
  [repo.id]: [{ ...shared, repoId: repo.id, hostId: 'local' as const }],
  [remoteRepo.id]: [{ ...shared, repoId: remoteRepo.id, hostId: 'ssh:gpu-vm' as const }]
}
const hostState = {
  repos: [repo, remoteRepo],
  worktreesByRepo: twinWorkspaces,
  wslHostStatuses: {}
}
const agent = (overrides: Partial<AgentStatusEntry>): AgentStatusEntry => ({
  paneKey: 'tab-remote:leaf-1',
  worktreeId: shared.id,
  state: 'waiting',
  prompt: '',
  updatedAt: NOW,
  stateStartedAt: NOW,
  stateHistory: [],
  ...overrides
})
const BOTH_MACHINES = new Map<ExecutionHostId, string[]>([
  ['local', [shared.id]],
  ['ssh:gpu-vm', [shared.id]]
])
const LOCAL_ONLY = new Map<ExecutionHostId, string[]>([['local', [shared.id]]])
const REMOTE_ONLY = new Map<ExecutionHostId, string[]>([['ssh:gpu-vm', [shared.id]]])
// One live tab in the shared id, its PTY on the SSH machine.
const remoteTerminal = {
  terminalTabs: { [shared.id]: [{ id: 'tab-remote' }] },
  livePtyIdsByTabId: { 'tab-remote': [toAppSshPtyId('gpu-vm', 'pty-1')] }
}
const WSL_ENV = 'wsl-ubuntu'
const WSL_HOST = toRuntimeExecutionHostId(WSL_ENV)
const wslRepo: Repo = { ...repo, id: 'repo-wsl', executionHostId: WSL_HOST }
const wslWorkspace = {
  ...worktree,
  id: composeWorktreeId('repo-wsl', '/home/dev/app'),
  repoId: wslRepo.id
}
const WSL_ONLY = new Map<ExecutionHostId, string[]>([[WSL_HOST, [wslWorkspace.id]]])
// A retained PTY on the WSL server, plus one whose create never reached a server.
const wslTerminals = {
  terminalTabs: { [wslWorkspace.id]: [{ id: 'tab-wsl' }, { id: 'tab-unstarted' }] },
  livePtyIdsByTabId: {
    'tab-wsl': [toRemoteRuntimePtyId('pty-7', WSL_ENV)],
    'tab-unstarted': ['pty-local']
  }
}
const wslStatus = (state: WslHostConnectionState) => ({
  [WSL_ENV]: { environmentId: WSL_ENV, distro: 'Ubuntu', state, detail: null }
})
const countTerminals = (scope: ReadonlyMap<ExecutionHostId, readonly string[]>) =>
  countOpenSessions(hostState, scope, { ...remoteTerminal, openChatHostsByWorktreeId: new Map() })
    .terminals

describe('countOpenSessions', () => {
  it("counts a twin workspace's live terminal only on the machine its PTY runs on", () => {
    expect(countTerminals(BOTH_MACHINES)).toBe(1)
    expect(countTerminals(LOCAL_ONLY)).toBe(0)
    expect(countTerminals(REMOTE_ONLY)).toBe(1)
  })

  it("counts a twin's live terminal only under its own machine section", () => {
    const row = { hostWorktreeIds: BOTH_MACHINES, worktreeIds: [shared.id] }
    expect(countTerminals(getHeaderWorkspaceScope({ ...row, hostId: 'local' }))).toBe(0)
    expect(countTerminals(getHeaderWorkspaceScope({ ...row, hostId: 'ssh:gpu-vm' }))).toBe(1)
  })

  it('counts every open chat and every live terminal, not the workspaces holding them', () => {
    const sessions = countOpenSessions(hostState, LOCAL_ONLY, {
      terminalTabs: { [shared.id]: [{ id: 'tab-1' }, { id: 'tab-2' }] },
      livePtyIdsByTabId: { 'tab-1': ['pty-1', 'pty-2'], 'tab-2': ['pty-3'] },
      openChatHostsByWorktreeId: new Map([[shared.id, ['local', 'local']]])
    })
    expect(sessions).toEqual({ chats: 2, terminals: 3 })
  })

  it('counts no live terminal on a stopped distro, as the workspace card does', () => {
    const countOnWsl = (state: WslHostConnectionState) =>
      countOpenSessions(
        {
          repos: [wslRepo],
          worktreesByRepo: { [wslRepo.id]: [wslWorkspace] },
          wslHostStatuses: wslStatus(state)
        },
        WSL_ONLY,
        { ...wslTerminals, openChatHostsByWorktreeId: new Map() }
      ).terminals
    expect(countOnWsl('ready')).toBe(1)
    expect(countOnWsl('distro-stopped')).toBe(0)
  })
})

describe('strongestProjectStatus', () => {
  it.each<[WorktreeStatus[], boolean, WorktreeStatus]>([
    [['working', 'permission', 'monitoring'], true, 'permission'],
    [['working', 'failed'], true, 'failed'],
    [['monitoring', 'working'], true, 'working'],
    [['monitoring', 'done'], true, 'monitoring'],
    [['done', 'inactive'], true, 'active'],
    [['done'], false, 'inactive']
  ])('reads %j with an open session %s as %s', (statuses, hasOpenSession, expected) => {
    expect(strongestProjectStatus(statuses, hasOpenSession)).toBe(expected)
  })
})

describe('useProjectActivity', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    useAppStore.setState(useAppStore.getInitialState(), true)
  })

  it("recounts when an agent's pane moves to another machine", () => {
    vi.useFakeTimers({ now: NOW })
    const paneAgent = agent({ paneKey: `tab-1:${LEAF_ID}` })
    const layoutOn = (ptyId: string) => ({
      'tab-1': { ...makeLayout(), ptyIdsByLeafId: { [LEAF_ID]: ptyId } }
    })
    useAppStore.setState({
      repos: [repo, remoteRepo],
      worktreesByRepo: twinWorkspaces,
      agentStatusByPaneKey: acceptedAgentStatuses([[paneAgent.paneKey, paneAgent]]),
      terminalLayoutsByTabId: layoutOn('pty-local')
    })
    const { result } = renderHook(() => useProjectActivity(LOCAL_ONLY))
    expect(result.current.status).toBe('permission')

    act(() => {
      useAppStore.setState({ terminalLayoutsByTabId: layoutOn(toAppSshPtyId('gpu-vm', 'pty-9')) })
    })
    expect(result.current.status).not.toBe('permission')
  })

  it('recounts terminals when the WSL distro stops', () => {
    vi.useFakeTimers({ now: NOW })
    useAppStore.setState({
      repos: [wslRepo],
      worktreesByRepo: { [wslRepo.id]: [wslWorkspace] },
      tabsByWorktree: {
        [wslWorkspace.id]: [makeTab({ id: 'tab-wsl', worktreeId: wslWorkspace.id })]
      },
      ptyIdsByTabId: { 'tab-wsl': wslTerminals.livePtyIdsByTabId['tab-wsl'] },
      wslHostStatuses: wslStatus('ready')
    })
    const { result } = renderHook(() => useProjectActivity(WSL_ONLY))
    expect(result.current.terminals).toBe(1)

    act(() => {
      useAppStore.setState({ wslHostStatuses: wslStatus('distro-stopped') })
    })
    expect(result.current.terminals).toBe(0)
  })

  it('shows both chats and needs you when one works and the other waits', () => {
    vi.useFakeTimers({ now: NOW })
    const chats = ['session-working', 'session-waiting']
    const statusOf = (sessionId: string, state: 'working' | 'waiting') =>
      agent({ paneKey: chatPaneKey(sessionId), state, structuredHostOwned: true })
    const statuses = [statusOf(chats[0], 'working'), statusOf(chats[1], 'waiting')]
    useAppStore.setState({
      repos: [repo],
      worktreesByRepo: { [repo.id]: twinWorkspaces[repo.id] },
      unifiedTabsByWorktree: {
        [shared.id]: chats.map((entityId) =>
          makeStructuredChatTab({ id: `tab-${entityId}`, worktreeId: shared.id, entityId })
        )
      },
      agentStatusByPaneKey: acceptedAgentStatuses(statuses.map((entry) => [entry.paneKey, entry]))
    })
    const { result } = renderHook(() => useProjectActivity(LOCAL_ONLY))
    expect(result.current).toEqual({ chats: 2, terminals: 0, status: 'permission' })
  })

  it('keeps a terminal open after 31 minutes without an agent update', () => {
    vi.useFakeTimers({ now: NOW + 31 * 60_000 })
    const quietAgent = agent({ paneKey: `tab-1:${LEAF_ID}`, state: 'working' })
    useAppStore.setState({
      repos: [repo],
      worktreesByRepo: { [repo.id]: twinWorkspaces[repo.id] },
      tabsByWorktree: { [shared.id]: [makeTab({ id: 'tab-1', worktreeId: shared.id })] },
      ptyIdsByTabId: { 'tab-1': ['pty-1'] },
      agentStatusByPaneKey: acceptedAgentStatuses([[quietAgent.paneKey, quietAgent]])
    })
    const { result } = renderHook(() => useProjectActivity(LOCAL_ONLY))
    expect(result.current).toEqual({ chats: 0, terminals: 1, status: 'active' })
  })
})
