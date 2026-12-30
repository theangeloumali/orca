import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  REBOOT_RESUME_START_CONCURRENCY,
  createPerWindowSweeps,
  waitUntilWindowReady,
  runRebootResumeSweep,
  type RebootResumeSweepDeps
} from './reboot-resume-sweep'
import type { AgentResumeWindow } from '../../../daemon/resume-window/agent-resume-window'
import type { RebootResumePane } from './slept-workspace-wake'

function pane(tabId: string, heldByMain: boolean): RebootResumePane {
  return {
    pane: { worktreeId: 'repo::/wt', tabId, leafId: 'leaf-1' },
    paneKey: `${tabId}:leaf-1`,
    heldByMain
  }
}

function deferred() {
  let release: () => void = () => {}
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

function setup(overrides: Partial<RebootResumeSweepDeps> = {}) {
  const log: string[] = []
  const deps: RebootResumeSweepDeps = {
    startInMain: vi.fn(async (target) => {
      log.push(`main:${target.tabId}`)
    }),
    wakeInWindow: vi.fn(async (_worktreeId, paneKey) => {
      log.push(`window:${paneKey}`)
      return true
    }),
    whenWindowReady: vi.fn(async () => {
      log.push('window-ready')
    }),
    ...overrides
  }
  return { deps, log }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('waitUntilWindowReady', () => {
  it('returns at once for a ready window, without subscribing for good', async () => {
    const unsubscribe = vi.fn()
    await waitUntilWindowReady(
      () => true,
      () => unsubscribe
    )
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('resolves when the window syncs its graph, then stops listening', async () => {
    let ready = false
    const listeners: (() => void)[] = []
    const unsubscribe = vi.fn()
    const waiting = waitUntilWindowReady(
      () => ready,
      (check) => {
        listeners.push(check)
        return unsubscribe
      }
    )
    listeners[0]?.()
    expect(unsubscribe).not.toHaveBeenCalled()
    ready = true
    listeners[0]?.()
    await waiting
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('gives up when the window never comes up', async () => {
    vi.useFakeTimers()
    const unsubscribe = vi.fn()
    const waiting = waitUntilWindowReady(
      () => false,
      () => unsubscribe,
      1_000
    )
    const rejection = expect(waiting).rejects.toThrow('window_not_ready')
    await vi.advanceTimersByTimeAsync(1_000)
    await rejection
    expect(unsubscribe).toHaveBeenCalledOnce()
  })
})

describe('runRebootResumeSweep', () => {
  it('does nothing without panes', async () => {
    const { deps } = setup()
    await runRebootResumeSweep([], deps)
    expect(deps.startInMain).not.toHaveBeenCalled()
    expect(deps.whenWindowReady).not.toHaveBeenCalled()
  })

  it('starts panes main holds itself and sends the rest to the window', async () => {
    const { deps } = setup()
    await runRebootResumeSweep([pane('mine', true), pane('theirs', false)], deps)
    expect(deps.startInMain).toHaveBeenCalledWith({
      worktreeId: 'repo::/wt',
      tabId: 'mine',
      leafId: 'leaf-1'
    })
    expect(deps.wakeInWindow).toHaveBeenCalledWith('repo::/wt', 'theirs:leaf-1')
  })

  it('waits for the window only when a pane needs it', async () => {
    const mainOnly = setup()
    await runRebootResumeSweep([pane('mine', true)], mainOnly.deps)
    expect(mainOnly.deps.whenWindowReady).not.toHaveBeenCalled()

    const windowed = setup()
    await runRebootResumeSweep([pane('theirs', false)], windowed.deps)
    expect(windowed.log.indexOf('window-ready')).toBeLessThan(
      windowed.log.indexOf('window:theirs:leaf-1')
    )
  })

  it('starts window panes in main when the window never comes up', async () => {
    const { deps } = setup({ whenWindowReady: vi.fn().mockRejectedValue(new Error('gone')) })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(runRebootResumeSweep([pane('theirs', false)], deps)).resolves.toBeUndefined()
    expect(deps.wakeInWindow).not.toHaveBeenCalled()
    expect(deps.startInMain).toHaveBeenCalledWith({
      worktreeId: 'repo::/wt',
      tabId: 'theirs',
      leafId: 'leaf-1'
    })
    warn.mockRestore()
  })

  it('leaves a pane to the window when the window declines its wake', async () => {
    const { deps } = setup({ wakeInWindow: vi.fn().mockResolvedValue(false) })
    await runRebootResumeSweep([pane('theirs', false)], deps)
    expect(deps.startInMain).not.toHaveBeenCalled()
  })

  it('starts the panes main holds before the ones waiting on the window', async () => {
    const gate = deferred()
    const { deps, log } = setup({
      whenWindowReady: vi.fn(async () => {
        await gate.promise
      })
    })
    const sweep = runRebootResumeSweep(
      [pane('w1', false), pane('w2', false), pane('m1', true), pane('m2', true), pane('m3', true)],
      deps
    )
    await vi.waitFor(() => expect(log).toEqual(['main:m1', 'main:m2', 'main:m3']))
    gate.release()
    await sweep
    expect(log.slice(3).sort()).toEqual(['window:w1:leaf-1', 'window:w2:leaf-1'])
  })

  it('keeps at most three starts in flight and refills as one finishes', async () => {
    const gates = Array.from({ length: 5 }, deferred)
    let started = 0
    const { deps } = setup({
      startInMain: vi.fn(async () => {
        const gate = gates[started]
        started += 1
        await gate?.promise
      })
    })
    const sweep = runRebootResumeSweep(
      ['a', 'b', 'c', 'd', 'e'].map((tabId) => pane(tabId, true)),
      deps
    )
    await vi.waitFor(() => expect(started).toBe(REBOOT_RESUME_START_CONCURRENCY))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(started).toBe(3)
    gates[0]?.release()
    await vi.waitFor(() => expect(started).toBe(4))
    gates[1]?.release()
    await vi.waitFor(() => expect(started).toBe(5))
    gates.forEach((gate) => gate.release())
    await sweep
  })

  it('goes on past a failed start and a refused wake', async () => {
    const { deps } = setup({
      startInMain: vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined),
      wakeInWindow: vi.fn().mockRejectedValue(new Error('timed out'))
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(
      runRebootResumeSweep([pane('a', true), pane('b', true), pane('c', false)], deps)
    ).resolves.toBeUndefined()
    expect(deps.startInMain).toHaveBeenCalledTimes(2)
    expect(deps.wakeInWindow).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })
})

describe('createPerWindowSweeps', () => {
  const window = (id: string) => ({ id, reason: 'heal' as const, startedAtMs: 1, endedAtMs: 2 })

  it('runs one sweep per window and shares it with repeat callers', async () => {
    const sweep = vi.fn(async () => {})
    const sweepWindow = createPerWindowSweeps(sweep)
    const first = sweepWindow(window('heal-1'))
    expect(sweepWindow(window('heal-1'))).toBe(first)
    await first
    expect(sweep).toHaveBeenCalledTimes(1)
  })

  it('starts a fresh sweep for each later window', async () => {
    const sweep = vi.fn(async (_opened: AgentResumeWindow) => {})
    const sweepWindow = createPerWindowSweeps(sweep)
    await sweepWindow(window('reboot-1'))
    await sweepWindow(window('heal-2'))
    expect(sweep.mock.calls.map(([opened]) => opened.id)).toEqual(['reboot-1', 'heal-2'])
  })
})
