import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SleepingAgentSessionRecord } from '#shared/agent-session/lifecycle/agent-session-resume'
import { continueAfterRebootResume } from './spawn-reboot-continue'
import type * as AgentResumeWindow from '../../../daemon/resume-window/agent-resume-window'

type TestWindow = { id: string; reason: 'reboot' | 'heal'; startedAtMs: number; endedAtMs: number }
const daemon = vi.hoisted(() => {
  const state: { window: TestWindow | null; earlier: TestWindow[] } = { window: null, earlier: [] }
  return state
})
vi.mock('../../../daemon/resume-window/agent-resume-window', async (importOriginal) => {
  const real = await importOriginal<typeof AgentResumeWindow>()
  return {
    findAgentResumeWindowFor: (updatedAtMs: number, endedSinceMs: number) =>
      real.pickAgentResumeWindow(
        [...daemon.earlier, ...(daemon.window ? [daemon.window] : [])],
        updatedAtMs,
        endedSinceMs
      )
  }
})

// Each case gets its own pane: the once-per-pane memory outlives a test.
let PANE = 'tab-0:leaf-1'
let paneCount = 0
const SESSION = 'claude-session-1'
const providerSession = { key: 'session_id' as const, id: SESSION }

function savedRecord(
  overrides: Partial<SleepingAgentSessionRecord> = {}
): SleepingAgentSessionRecord {
  return {
    paneKey: PANE,
    worktreeId: 'wt-1',
    agent: 'claude',
    providerSession,
    prompt: 'refactor the parser',
    state: 'working',
    capturedAt: 1,
    updatedAt: 1,
    origin: 'live',
    ...overrides
  }
}

type Overrides = {
  resumeOrigin?: unknown
  connectionId?: string | null
  isReattach?: boolean
  verdict?: 'admitted' | 'chat-home'
  record?: SleepingAgentSessionRecord | undefined
  settingOn?: boolean
  heldByWorker?: boolean
  resumeProviderSession?: { key: 'session_id'; id: string } | undefined
}

function spawnCtx(overrides: Overrides = {}) {
  const continueRebootResumedAgent = vi.fn(async () => {})
  const markResumedPaneLive = vi.fn(async () => {})
  const record = 'record' in overrides ? overrides.record : savedRecord()
  const ctx = {
    args: {
      resumeOrigin: 'resumeOrigin' in overrides ? overrides.resumeOrigin : 'saved',
      connectionId: overrides.connectionId ?? null,
      resumeProviderSession:
        'resumeProviderSession' in overrides ? overrides.resumeProviderSession : providerSession
    },
    result: { isReattach: overrides.isReattach ?? false },
    resumeAdmission: {
      verdict: overrides.verdict ?? 'admitted',
      refused: { agent: 'claude', providerSession },
      sourceRecord: record
    } as const,
    deps: {
      runtime: {
        parts: {
          recovery: {
            rebootResume: {
              isWorkerRestartResumePane: () => overrides.heldByWorker ?? false,
              continueRebootResumedAgent,
              markResumedPaneLive
            }
          }
        }
      },
      store: {
        getSettings: () => ({ nativeChatResumeWorkOnRestart: overrides.settingOn ?? true })
      }
    }
  }
  return { ctx, continueRebootResumedAgent, markResumedPaneLive }
}

const TEN_MINUTES_MS = 10 * 60_000

let windowCount = 0

function launchedAgo(ms: number, startedAtMs = 0): TestWindow {
  windowCount += 1
  return { id: `window-${windowCount}`, reason: 'reboot', startedAtMs, endedAtMs: Date.now() - ms }
}

beforeEach(() => {
  daemon.earlier = []
  daemon.window = launchedAgo(1_000)
  paneCount += 1
  PANE = `tab-${paneCount}:leaf-1`
})

describe('a saved resume after a reboot', () => {
  it('continues a mid-turn local pane exactly once', () => {
    const { ctx, continueRebootResumedAgent } = spawnCtx()
    continueAfterRebootResume(ctx, PANE)
    continueAfterRebootResume(ctx, PANE)
    expect(continueRebootResumedAgent).toHaveBeenCalledExactlyOnceWith({
      paneKey: PANE,
      agent: 'claude',
      sessionId: SESSION,
      spawnedAt: expect.any(Number)
    })
  })

  it.each<[string, Overrides]>([
    ['the saved record is done', { record: savedRecord({ state: 'done' }) }],
    [
      'the saved record was a workspace sleep',
      { record: savedRecord({ origin: 'worktree-sleep' }) }
    ],
    ['the saved record has no origin', { record: savedRecord({ origin: undefined }) }],
    ['the saved record is waiting', { record: savedRecord({ state: 'waiting' }) }],
    ['there is no saved record', { record: undefined }],
    ['the setting is off', { settingOn: false }],
    ['the resume is remote', { connectionId: 'ssh-1' }],
    ['the saved record is remote', { record: savedRecord({ connectionId: 'ssh-1' }) }],
    ['a restarted worker holds the pane', { heldByWorker: true }],
    ['the spawn is a reattach', { isReattach: true }],
    ['the resume was not a saved one', { resumeOrigin: 'user' }],
    ['the resume was refused', { verdict: 'chat-home' }]
  ])('sends nothing when %s', (_name, overrides) => {
    const { ctx, continueRebootResumedAgent } = spawnCtx(overrides)
    continueAfterRebootResume(ctx, PANE)
    expect(continueRebootResumedAgent).not.toHaveBeenCalled()
  })

  it('stamps the saved record live in this boot, reboot or not', () => {
    daemon.window = null
    const { ctx, markResumedPaneLive } = spawnCtx({ record: savedRecord({ state: 'done' }) })
    continueAfterRebootResume(ctx, PANE)
    expect(markResumedPaneLive).toHaveBeenCalledExactlyOnceWith(savedRecord({ state: 'done' }))
  })

  it.each<[string, Overrides]>([
    ['the spawn is a reattach', { isReattach: true }],
    ['the resume was not a saved one', { resumeOrigin: 'user' }],
    ['the resume was refused', { verdict: 'chat-home' }],
    ['there is no saved record', { record: undefined }]
  ])('stamps nothing when %s', (_name, overrides) => {
    const { ctx, markResumedPaneLive } = spawnCtx(overrides)
    continueAfterRebootResume(ctx, PANE)
    expect(markResumedPaneLive).not.toHaveBeenCalled()
  })

  it('sends nothing for a record written before the boot that ended', () => {
    daemon.window = launchedAgo(1_000, 100)
    const { ctx, continueRebootResumedAgent } = spawnCtx({ record: savedRecord({ updatedAt: 99 }) })
    continueAfterRebootResume(ctx, PANE)
    expect(continueRebootResumedAgent).not.toHaveBeenCalled()
  })

  it('keeps a record written exactly when the boot that ended began', () => {
    daemon.window = launchedAgo(1_000, 5)
    const { ctx, continueRebootResumedAgent } = spawnCtx({ record: savedRecord({ updatedAt: 5 }) })
    continueAfterRebootResume(ctx, PANE)
    expect(continueRebootResumedAgent).toHaveBeenCalledTimes(1)
  })

  it('sends nothing when no window is open: a cold restore without a reboot', () => {
    daemon.window = null
    const { ctx, continueRebootResumedAgent } = spawnCtx()
    continueAfterRebootResume(ctx, PANE)
    expect(continueRebootResumedAgent).not.toHaveBeenCalled()
  })

  it('continues up to ten minutes after launch and not a moment later', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 })
    daemon.window = launchedAgo(TEN_MINUTES_MS)
    const inside = spawnCtx()
    continueAfterRebootResume(inside.ctx, PANE)
    expect(inside.continueRebootResumedAgent).toHaveBeenCalledTimes(1)

    daemon.window = launchedAgo(TEN_MINUTES_MS + 1_000)
    const outside = spawnCtx()
    continueAfterRebootResume(outside.ctx, PANE)
    expect(outside.continueRebootResumedAgent).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('asks once per pane and conversation, even when a gate refused the first resume', () => {
    continueAfterRebootResume(spawnCtx({ settingOn: false }).ctx, PANE)
    const later = spawnCtx()
    continueAfterRebootResume(later.ctx, PANE)
    expect(later.continueRebootResumedAgent).not.toHaveBeenCalled()
  })

  it('keeps the reboot continue when a heal window opens before the pane resumes', () => {
    const now = Date.now()
    daemon.earlier = [launchedAgo(1_000)]
    daemon.window = {
      id: 'heal-later',
      reason: 'heal',
      startedAtMs: now - 900,
      endedAtMs: now - 100
    }
    const { ctx, continueRebootResumedAgent } = spawnCtx()
    continueAfterRebootResume(ctx, PANE)
    expect(continueRebootResumedAgent).toHaveBeenCalledTimes(1)
  })

  it('asks again for the same pane once a later window opens', () => {
    const first = spawnCtx()
    continueAfterRebootResume(first.ctx, PANE)
    daemon.earlier = [daemon.window!]
    daemon.window = launchedAgo(500)
    const second = spawnCtx()
    continueAfterRebootResume(second.ctx, PANE)
    continueAfterRebootResume(second.ctx, PANE)
    expect(first.continueRebootResumedAgent).toHaveBeenCalledTimes(1)
    expect(second.continueRebootResumedAgent).toHaveBeenCalledTimes(1)
  })

  it('asks again for another conversation in the same pane', () => {
    const first = spawnCtx()
    continueAfterRebootResume(first.ctx, PANE)
    const other = { ...providerSession, id: 'claude-session-2' }
    const second = spawnCtx({
      record: savedRecord({ providerSession: other }),
      resumeProviderSession: other
    })
    continueAfterRebootResume(
      {
        ...second.ctx,
        resumeAdmission: {
          ...second.ctx.resumeAdmission,
          refused: { agent: 'claude', providerSession: other }
        }
      },
      PANE
    )
    expect(first.continueRebootResumedAgent).toHaveBeenCalledTimes(1)
    expect(second.continueRebootResumedAgent).toHaveBeenCalledTimes(1)
  })

  it.each<[string, Overrides]>([
    [
      'the agent launch was dropped and a plain shell started',
      { resumeProviderSession: undefined }
    ],
    [
      'the spawn resumed another conversation',
      { resumeProviderSession: { key: 'session_id', id: 'other' } }
    ]
  ])('sends nothing when %s', (_name, overrides) => {
    daemon.window = launchedAgo(0)
    const { ctx, continueRebootResumedAgent } = spawnCtx(overrides)
    continueAfterRebootResume(ctx, PANE)
    expect(continueRebootResumedAgent).not.toHaveBeenCalled()
  })

  it('swallows a failed continue instead of failing the spawn', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { ctx, continueRebootResumedAgent } = spawnCtx()
    continueRebootResumedAgent.mockRejectedValueOnce(new Error('composer never came up'))
    expect(() => continueAfterRebootResume(ctx, PANE)).not.toThrow()
    await vi.waitFor(() => expect(warn).toHaveBeenCalled())
    warn.mockRestore()
  })
})
