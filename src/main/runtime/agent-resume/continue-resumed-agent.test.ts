import { describe, expect, it, vi } from 'vitest'
import type { RuntimeTerminalPromptSubmitHold } from '../../../shared/terminal/runtime/runtime-terminal-send-contract'
import { AGENT_SESSION_RESTART_CONTINUATION_MESSAGE } from '../../../shared/agent-session/lifecycle/stopping/agent-session-restart-continuation'
import {
  agentTurnStartedSince,
  continueResumedAgent,
  rebootContinueStillWanted,
  wantsRebootContinue
} from './continue-resumed-agent'

function fakeDeps(overrides: { ready?: boolean[] } = {}) {
  const readiness = [...(overrides.ready ?? [true])]
  return {
    waitForAgentReady: vi.fn(async () => readiness.shift() ?? true),
    sendPrompt: vi.fn(
      async (): Promise<boolean | { withheldFor: RuntimeTerminalPromptSubmitHold }> => true
    ),
    setTimer: vi.fn((run: () => void) => {
      run()
      return { cancel: () => {} }
    })
  }
}

const request = { handle: 'h1', agent: 'claude' as const, requestId: 'pane:s1:reboot-continue' }

describe('continueResumedAgent', () => {
  it('sends the continue message once the composer is up', async () => {
    const deps = fakeDeps()
    const sent = await continueResumedAgent(deps, { ...request, stillWanted: () => true })
    expect(sent).toBe(true)
    expect(deps.sendPrompt).toHaveBeenCalledExactlyOnceWith(
      'h1',
      AGENT_SESSION_RESTART_CONTINUATION_MESSAGE,
      'pane:s1:reboot-continue'
    )
  })

  it('waits for a composer that is not up yet', async () => {
    const deps = fakeDeps({ ready: [false, false, true] })
    await continueResumedAgent(deps, { ...request, stillWanted: () => true })
    expect(deps.waitForAgentReady).toHaveBeenCalledTimes(3)
    expect(deps.sendPrompt).toHaveBeenCalledTimes(1)
  })

  it('skips the wait when the composer was seen already', async () => {
    const deps = fakeDeps()
    await continueResumedAgent(deps, { ...request, agentReady: true, stillWanted: () => true })
    expect(deps.waitForAgentReady).not.toHaveBeenCalled()
    expect(deps.sendPrompt).toHaveBeenCalledTimes(1)
  })

  it('sends nothing when the continue is no longer wanted after the wait', async () => {
    const deps = fakeDeps()
    const sent = await continueResumedAgent(deps, { ...request, stillWanted: () => false })
    expect(sent).toBe(true)
    expect(deps.sendPrompt).not.toHaveBeenCalled()
  })

  it('gives up with an error when the composer never comes up', async () => {
    const deps = fakeDeps()
    deps.waitForAgentReady.mockResolvedValue(false)
    // Each retry sleep moves the clock, so the 60 s budget runs out without waiting for it.
    deps.setTimer.mockImplementation((run: () => void) => {
      vi.setSystemTime(Date.now() + 2_000)
      run()
      return { cancel: () => {} }
    })
    vi.useFakeTimers()
    try {
      await expect(
        continueResumedAgent(deps, { ...request, stillWanted: () => true })
      ).rejects.toThrow('restart_resume_agent_not_ready')
      expect(deps.sendPrompt).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('reports a withheld Enter instead of retrying it', async () => {
    const deps = fakeDeps()
    const withheldFor: RuntimeTerminalPromptSubmitHold = 'terminal-input'
    deps.sendPrompt.mockResolvedValueOnce({ withheldFor })
    const sent = await continueResumedAgent(deps, { ...request, stillWanted: () => true })
    expect(sent).toEqual({ withheldFor })
    expect(deps.sendPrompt).toHaveBeenCalledTimes(1)
  })
})

describe('wantsRebootContinue', () => {
  const working = {
    state: 'working' as const,
    connectionId: null,
    origin: 'live' as const,
    updatedAt: 1_000
  }
  const base = {
    record: working,
    resumeWorkOnRestart: true,
    heldByWorkerResume: false,
    previousBootStartedAtMs: 1_000,
    rebootLaunchedAtMs: 5_000
  }

  it('wants a local pane that was mid-turn when the setting is on', () => {
    expect(wantsRebootContinue(base)).toBe(true)
  })

  it('wants a pane saved at quit as well as one live at the stop', () => {
    expect(wantsRebootContinue({ ...base, record: { ...working, origin: 'quit' as const } })).toBe(
      true
    )
  })

  it('wants a pane whose main agent was mid-turn under child work', () => {
    const mainAgent = { state: 'working' as const, stateStartedAt: 900 }
    expect(wantsRebootContinue({ ...base, record: { ...working, mainAgent } })).toBe(true)
  })

  it.each([
    ['no saved record', { ...base, record: undefined }],
    [
      'a main agent whose turn was over while a subagent kept the row working',
      {
        ...base,
        record: {
          ...working,
          mainAgent: { state: 'done' as const, outcome: 'success' as const, stateStartedAt: 900 }
        }
      }
    ],
    ['a finished turn', { ...base, record: { ...working, state: 'done' as const } }],
    ['a turn waiting on the user', { ...base, record: { ...working, state: 'waiting' as const } }],
    ['a remote connection', { ...base, record: { ...working, connectionId: 'ssh-1' } }],
    ['a workspace sleep', { ...base, record: { ...working, origin: 'worktree-sleep' as const } }],
    ['no origin', { ...base, record: { ...working, origin: undefined } }],
    ['a record from an earlier boot', { ...base, record: { ...working, updatedAt: 999 } }],
    ['a record this launch already rewrote', { ...base, record: { ...working, updatedAt: 5_000 } }],
    ['the setting off', { ...base, resumeWorkOnRestart: false }],
    ['a worker the orchestration resume holds', { ...base, heldByWorkerResume: true }]
  ])('does not want %s', (_name, facts) => {
    expect(wantsRebootContinue(facts)).toBe(false)
  })
})

describe('agentTurnStartedSince', () => {
  const spawnedAt = 10_000
  const doneRow = { state: 'done' as const, stateStartedAt: 12_000 }

  it('sees a turn still working that began after the spawn', () => {
    expect(
      agentTurnStartedSince([{ state: 'working', stateStartedAt: spawnedAt }], spawnedAt)
    ).toBe(true)
  })

  it('sees a turn that began and finished after the spawn', () => {
    expect(agentTurnStartedSince([{ ...doneRow, turnStartedAt: 11_000 }], spawnedAt)).toBe(true)
  })

  it.each([
    ['no rows', []],
    ['a resume that only reported done', [doneRow]],
    ['a turn that finished before the spawn', [{ ...doneRow, turnStartedAt: 9_000 }]],
    [
      'a turn working since before the spawn',
      [{ state: 'working' as const, stateStartedAt: 9_000 }]
    ],
    [
      'a hydrated row the agent has not confirmed',
      [{ ...doneRow, turnStartedAt: 11_000, restoredUnconfirmed: true }]
    ]
  ])('sees no turn from %s', (_name, rows) => {
    expect(agentTurnStartedSince(rows, spawnedAt)).toBe(false)
  })
})

describe('rebootContinueStillWanted', () => {
  const spawnedAt = 10_000
  const idleRows = [{ state: 'done' as const, stateStartedAt: 12_000 }]

  it('goes on for the conversation it resumed, or one that has not reported yet', () => {
    for (const conversation of ['own', 'unknown'] as const) {
      expect(rebootContinueStillWanted({ rows: idleRows, conversation, spawnedAt })).toBe(true)
    }
  })

  it('drops the continue once the pane runs another conversation', () => {
    expect(rebootContinueStillWanted({ rows: idleRows, conversation: 'other', spawnedAt })).toBe(
      false
    )
  })

  it('drops the continue once a turn began after the spawn', () => {
    const rows = [{ ...idleRows[0], turnStartedAt: 11_000 }]
    expect(rebootContinueStillWanted({ rows, conversation: 'own', spawnedAt })).toBe(false)
  })
})
