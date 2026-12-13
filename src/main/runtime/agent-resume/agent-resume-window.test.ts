import { beforeEach, describe, expect, it, vi } from 'vitest'

type WindowModule = typeof import('./agent-resume-window')
let windows: WindowModule

beforeEach(async () => {
  vi.resetModules()
  windows = await import('./agent-resume-window')
})

describe('agent resume window', () => {
  it('has no window before one opens', () => {
    expect(windows.getAgentResumeWindow()).toBeNull()
  })

  it('opens a window with its own id and makes it current', () => {
    const opened = windows.openAgentResumeWindow({ reason: 'heal', startedAtMs: 10, endedAtMs: 20 })
    expect(opened).toMatchObject({ reason: 'heal', startedAtMs: 10, endedAtMs: 20 })
    expect(windows.getAgentResumeWindow()).toBe(opened)
  })

  it('gives every window a fresh id so per-window dedupe starts over', () => {
    const first = windows.openAgentResumeWindow({ reason: 'reboot', startedAtMs: 1, endedAtMs: 2 })
    const second = windows.openAgentResumeWindow({ reason: 'heal', startedAtMs: 3, endedAtMs: 4 })
    expect(second.id).not.toBe(first.id)
    expect(windows.getAgentResumeWindow()).toBe(second)
  })

  it('tells listeners about each window until they unsubscribe', () => {
    const seen: string[] = []
    const stop = windows.onAgentResumeWindowOpened((window) => seen.push(window.reason))
    windows.openAgentResumeWindow({ reason: 'reboot', startedAtMs: 1, endedAtMs: 2 })
    stop()
    windows.openAgentResumeWindow({ reason: 'heal', startedAtMs: 3, endedAtMs: 4 })
    expect(seen).toEqual(['reboot'])
  })

  it('keeps notifying the rest when one listener throws', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const seen: string[] = []
    windows.onAgentResumeWindowOpened(() => {
      throw new Error('boom')
    })
    windows.onAgentResumeWindowOpened((window) => seen.push(window.reason))
    windows.openAgentResumeWindow({ reason: 'heal', startedAtMs: 1, endedAtMs: 2 })
    expect(seen).toEqual(['heal'])
    expect(warn).toHaveBeenCalled()
  })
})
