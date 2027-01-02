import { describe, expect, it } from 'vitest'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  toSshExecutionHostId
} from '#shared/execution-host/execution-host'
import { toRemoteRuntimePtyId } from '#shared/remote-runtime/remote-runtime-pty-id'
import type { WslHostConnectionState } from '#shared/remote-runtime/wsl-hosts/wsl-host-types'
import type { Repo } from '#shared/repository/repo-types'
import {
  repo,
  worktree
} from '@/components/sidebar/worktree-list/grouping/worktree-list-groups-test-fixtures'
import { makeStructuredChatTab } from '@/store/slices/tabs/tab-group.test-fixture'
import { chatPaneKey } from '#shared/agent-session/view/structured-agent-session-projection'
import {
  hasLiveTerminalOnHost,
  hasOpenSessionOnHost,
  type TerminalHostState
} from './live-terminal-on-host'
import { getOpenChatHostsByWorktreeId } from './visible-worktree-activity-inputs'

const WSL_ENV = 'wsl-ubuntu'
const WSL_HOST = toRuntimeExecutionHostId(WSL_ENV)
const wslRepo: Repo = { ...repo, id: 'repo-wsl', executionHostId: WSL_HOST }
const shared = { ...worktree, id: 'wt-shared' }
const stateWithDistro = (state: WslHostConnectionState): TerminalHostState => ({
  repos: [wslRepo, repo],
  worktreesByRepo: {
    [wslRepo.id]: [{ ...shared, repoId: wslRepo.id, hostId: WSL_HOST }],
    [repo.id]: [{ ...shared, repoId: repo.id, hostId: LOCAL_EXECUTION_HOST_ID }]
  },
  wslHostStatuses: {
    [WSL_ENV]: { environmentId: WSL_ENV, distro: 'Ubuntu', state, detail: null }
  }
})
const terminalTabs = { [shared.id]: [{ id: 'tab-local' }, { id: 'tab-wsl' }] }
const ptyIdsByTabId = {
  'tab-local': ['pty-local'],
  'tab-wsl': [toRemoteRuntimePtyId('pty-7', WSL_ENV)]
}
const isLiveOn = (state: WslHostConnectionState, hostId: typeof WSL_HOST | 'local') =>
  hasLiveTerminalOnHost(stateWithDistro(state), terminalTabs, ptyIdsByTabId, shared.id, hostId)

describe('hasLiveTerminalOnHost', () => {
  it("keeps a twin's local terminal live while its WSL twin's distro is stopped", () => {
    expect(isLiveOn('distro-stopped', LOCAL_EXECUTION_HOST_ID)).toBe(true)
    expect(isLiveOn('distro-stopped', WSL_HOST)).toBe(false)
    expect(isLiveOn('ready', WSL_HOST)).toBe(true)
  })

  it("ends an SSH alias host's terminals when the WSL distro behind it stops", () => {
    const aliasHost = toSshExecutionHostId('box')
    const aliasRepo: Repo = {
      ...repo,
      id: 'repo-alias',
      connectionId: 'box',
      executionHostId: WSL_HOST
    }
    const state: TerminalHostState = {
      ...stateWithDistro('distro-stopped'),
      repos: [aliasRepo, repo],
      worktreesByRepo: {
        [aliasRepo.id]: [
          { ...shared, repoId: aliasRepo.id, hostId: aliasHost, runtimeOwnerEnvironmentId: WSL_ENV }
        ],
        [repo.id]: [{ ...shared, repoId: repo.id, hostId: LOCAL_EXECUTION_HOST_ID }]
      }
    }
    const isLive = (hostId: typeof aliasHost | 'local') =>
      hasLiveTerminalOnHost(state, terminalTabs, ptyIdsByTabId, shared.id, hostId)

    expect(isLive(aliasHost)).toBe(false)
    expect(isLive(LOCAL_EXECUTION_HOST_ID)).toBe(true)
  })
})

describe('hasOpenSessionOnHost', () => {
  const SESSION_ID = '0298a0ee-4685-41dc-b6c0-e99b2a7bcd44'
  const chatOn = (executionHostId?: typeof WSL_HOST | 'local') => ({
    [shared.id]: [
      makeStructuredChatTab({
        id: 'tab-chat',
        worktreeId: shared.id,
        entityId: SESSION_ID,
        executionHostId
      })
    ]
  })
  const isOpenOn = (
    hostId: typeof WSL_HOST | 'local',
    tabs: ReturnType<typeof chatOn>,
    options: { sleptAt?: number | null; distro?: WslHostConnectionState } = {}
  ) =>
    hasOpenSessionOnHost(
      stateWithDistro(options.distro ?? 'ready'),
      {
        terminalTabs: {},
        livePtyIdsByTabId: {},
        openChatHostsByWorktreeId: getOpenChatHostsByWorktreeId(
          tabs,
          options.sleptAt === undefined ? {} : { [chatPaneKey(SESSION_ID)]: options.sleptAt }
        )
      },
      shared.id,
      hostId
    )

  it('keeps a workspace whose only session is an open chat', () => {
    expect(isOpenOn('local', chatOn('local'), { sleptAt: null })).toBe(true)
    expect(isOpenOn('local', chatOn('local'))).toBe(true)
  })

  it('drops a workspace whose only chat is asleep', () => {
    expect(isOpenOn('local', chatOn('local'), { sleptAt: 1_000 })).toBe(false)
  })

  it('credits a chat only to the machine that owns it', () => {
    expect(isOpenOn(WSL_HOST, chatOn('local'))).toBe(false)
    expect(isOpenOn(WSL_HOST, chatOn(WSL_HOST))).toBe(true)
    expect(isOpenOn('local', chatOn(WSL_HOST))).toBe(false)
  })

  it("credits a folder workspace's chat to the folder's own machine when the tab names none", () => {
    const folderKey = 'folder:11111111-1111-4111-8111-111111111111'
    const remoteHost = toSshExecutionHostId('box')
    const openChatHostsByWorktreeId = new Map([[folderKey, [null]]])
    expect(
      hasOpenSessionOnHost(
        stateWithDistro('ready'),
        { terminalTabs: {}, livePtyIdsByTabId: {}, openChatHostsByWorktreeId },
        folderKey,
        remoteHost
      )
    ).toBe(true)
  })

  it('ends a chat when the WSL distro it runs on stops', () => {
    expect(isOpenOn(WSL_HOST, chatOn(WSL_HOST), { distro: 'distro-stopped' })).toBe(false)
  })

  it('still counts a live terminal with no chat', () => {
    expect(
      hasOpenSessionOnHost(
        stateWithDistro('ready'),
        { terminalTabs, livePtyIdsByTabId: ptyIdsByTabId, openChatHostsByWorktreeId: new Map() },
        shared.id,
        'local'
      )
    ).toBe(true)
  })
})

describe('getOpenChatHostsByWorktreeId', () => {
  const chatTitled = (label: string) => ({
    'wt-1': [
      makeStructuredChatTab({
        id: 'tab-chat',
        worktreeId: 'wt-1',
        entityId: 'session-1',
        label
      })
    ]
  })

  it('keeps its identity when a chat is only renamed, so the list does not recompute', () => {
    const sleptAt = {}
    expect(getOpenChatHostsByWorktreeId(chatTitled('after'), sleptAt)).toBe(
      getOpenChatHostsByWorktreeId(chatTitled('before'), sleptAt)
    )
  })

  it('counts one conversation shown in two tabs once', () => {
    const [tab] = chatTitled('chat')['wt-1']
    const twice = { 'wt-1': [tab, { ...tab, id: 'tab-chat-copy' }] }
    expect(getOpenChatHostsByWorktreeId(twice, {}).get('wt-1')).toHaveLength(1)
  })

  it('counts it once when only one of its tabs names the machine', () => {
    const [tab] = chatTitled('chat')['wt-1']
    const twice = { 'wt-1': [tab, { ...tab, id: 'copy', executionHostId: 'local' as const }] }
    expect(getOpenChatHostsByWorktreeId(twice, {}).get('wt-1')).toEqual(['local'])
  })

  it('counts the same session id on two machines as two chats', () => {
    const [tab] = chatTitled('chat')['wt-1']
    const onTwoMachines = {
      'wt-1': [
        { ...tab, executionHostId: 'local' as const },
        { ...tab, id: 'remote', executionHostId: WSL_HOST }
      ]
    }
    expect(getOpenChatHostsByWorktreeId(onTwoMachines, {}).get('wt-1')).toHaveLength(2)
  })
})
