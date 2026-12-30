import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SleepingAgentSessionRecord } from '#shared/agent-session/lifecycle/agent-session-resume'

const storeState: {
  workspaceSessionReady: boolean
  sleepingAgentSessionsByPaneKey: Record<string, SleepingAgentSessionRecord>
} = vi.hoisted(() => ({
  workspaceSessionReady: true,
  sleepingAgentSessionsByPaneKey: {}
}))

const mocks = vi.hoisted(() => ({
  dispatchHibernatedAgentWake: vi.fn(),
  requestBackgroundTerminalWorktreeMount: vi.fn()
}))

vi.mock('@/store/index', () => ({
  useAppStore: {
    getState: () => storeState,
    subscribe: () => () => {}
  }
}))
vi.mock('@/store/terminals/agent-pane-sleep-in-flight', () => ({
  waitForAgentPaneSleep: async () => {}
}))
vi.mock('./hibernated-agent-wake-owners', () => ({
  dispatchHibernatedAgentWake: mocks.dispatchHibernatedAgentWake
}))
vi.mock('@/store/terminals/mounting/background-terminal-worktree-mount', () => ({
  requestBackgroundTerminalWorktreeMount: mocks.requestBackgroundTerminalWorktreeMount
}))
vi.mock('./resume-sleeping-agent-session', () => ({
  resumeSleepingAgentSessionsForWorktree: vi.fn()
}))
vi.mock('../../workspace/activation/worktree-agent-activation-gate', () => ({
  gateWorktreeAgentActivation: vi.fn()
}))
vi.mock('../../workspace/activation/worktree-activation-pty-inventory', () => ({
  resolveActivationPtyListScope: vi.fn()
}))

import { createBackgroundSleepingAgentWakeDispatcher } from './wake-sleeping-agents-in-background'

const WORKTREE = 'repo::/wt'
const TAB_ID = 'tab-1'
const PANE_KEY = `${TAB_ID}:00000000-0000-4000-8000-000000000001`

function saveWorkingAgent(origin: SleepingAgentSessionRecord['origin']): void {
  storeState.sleepingAgentSessionsByPaneKey = {
    [PANE_KEY]: {
      paneKey: PANE_KEY,
      tabId: TAB_ID,
      worktreeId: WORKTREE,
      agent: 'claude',
      providerSession: { key: 'session_id', id: 'session-1' },
      prompt: '',
      state: 'working',
      origin,
      capturedAt: 101,
      updatedAt: 101
    }
  }
}

describe('background wake after a reboot or a terminal-service heal', () => {
  let dispatcher: ReturnType<typeof createBackgroundSleepingAgentWakeDispatcher>

  beforeEach(() => {
    vi.clearAllMocks()
    dispatcher = createBackgroundSleepingAgentWakeDispatcher()
  })
  afterEach(() => {
    dispatcher.dispose()
  })

  it.each(['live', 'quit'] as const)(
    'wakes a saved %s record only with the reboot reason',
    async (origin) => {
      saveWorkingAgent(origin)

      expect(await dispatcher.request(WORKTREE, PANE_KEY)).toBe(false)
      expect(mocks.requestBackgroundTerminalWorktreeMount).not.toHaveBeenCalled()

      expect(await dispatcher.request(WORKTREE, PANE_KEY, { reason: 'reboot' })).toBe(true)
      expect(mocks.requestBackgroundTerminalWorktreeMount).toHaveBeenCalledWith({
        worktreeId: WORKTREE,
        tabIds: [TAB_ID],
        wakePaneKey: PANE_KEY
      })
    }
  )

  it('releases a mounted hidden pane in place without mounting it again', async () => {
    saveWorkingAgent('quit')
    mocks.dispatchHibernatedAgentWake.mockImplementationOnce(({ wokenClaimKeys }) =>
      wokenClaimKeys.add('claude:session-1')
    )

    expect(await dispatcher.request(WORKTREE, PANE_KEY, { reason: 'reboot' })).toBe(true)
    expect(mocks.requestBackgroundTerminalWorktreeMount).not.toHaveBeenCalled()
  })

  it('wakes a saved live record after a terminal-service heal too', async () => {
    saveWorkingAgent('live')
    expect(await dispatcher.request(WORKTREE, PANE_KEY, { reason: 'heal' })).toBe(true)
  })

  it('still declines a workspace-sleep record', async () => {
    saveWorkingAgent('worktree-sleep')
    expect(await dispatcher.request(WORKTREE, PANE_KEY, { reason: 'reboot' })).toBe(false)
  })
})
