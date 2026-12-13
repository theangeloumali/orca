import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as WindowModule from './agent-resume-window'

let windows: typeof WindowModule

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

  it('finds the newest window that cut off a record, among windows recent enough', () => {
    const reboot = windows.openAgentResumeWindow({
      reason: 'reboot',
      startedAtMs: 0,
      endedAtMs: 100
    })
    const heal = windows.openAgentResumeWindow({ reason: 'heal', startedAtMs: 150, endedAtMs: 200 })
    expect(windows.findAgentResumeWindowFor(50, 0)).toBe(reboot)
    expect(windows.findAgentResumeWindowFor(160, 0)).toBe(heal)
    expect(windows.findAgentResumeWindowFor(120, 0)).toBeNull()
    expect(windows.findAgentResumeWindowFor(50, 101)).toBeNull()
    expect(windows.getAgentResumeWindow()).toBe(heal)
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
