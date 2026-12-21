import { describe, expect, it, vi } from 'vitest'
import {
  hostIsAdoptable,
  parseSingleLoginwindowPid,
  retireHostFromEarlierLoginSession
} from './rust-pty-stranded-host'

const LOGIN_STARTED_MS = Date.UTC(2026, 11, 21, 5, 53, 6)

function deps(overrides: Partial<Parameters<typeof retireHostFromEarlierLoginSession>[0]> = {}) {
  const startedAt: Record<number, number | null> = {
    3943: LOGIN_STARTED_MS - 60_000,
    20328: LOGIN_STARTED_MS
  }
  return {
    readHostPid: async () => 3943,
    findLoginwindowPid: async () => 20328,
    readStartedAtMs: async (pid: number) => startedAt[pid] ?? null,
    kill: vi.fn(),
    ...overrides
  }
}

describe('retireHostFromEarlierLoginSession', () => {
  it('kills a host started before the current loginwindow, so new terminals avoid the dead session', async () => {
    const d = deps()
    await expect(retireHostFromEarlierLoginSession(d)).resolves.toBe(3943)
    expect(d.kill).toHaveBeenCalledWith(3943)
  })

  it('keeps a host started in the current login session', async () => {
    const d = deps({
      readStartedAtMs: async (pid) => (pid === 3943 ? LOGIN_STARTED_MS + 1_000 : LOGIN_STARTED_MS)
    })
    await expect(retireHostFromEarlierLoginSession(d)).resolves.toBeNull()
    expect(d.kill).not.toHaveBeenCalled()
  })

  it('keeps the host when no GUI login session exists', async () => {
    const d = deps({ findLoginwindowPid: async () => null })
    await expect(retireHostFromEarlierLoginSession(d)).resolves.toBeNull()
    expect(d.kill).not.toHaveBeenCalled()
  })

  it('keeps the host when a start time cannot be read', async () => {
    const d = deps({ readStartedAtMs: async () => null })
    await expect(retireHostFromEarlierLoginSession(d)).resolves.toBeNull()
    expect(d.kill).not.toHaveBeenCalled()
  })

  it('keeps the host when its pid file is missing', async () => {
    const d = deps({ readHostPid: async () => null })
    await expect(retireHostFromEarlierLoginSession(d)).resolves.toBeNull()
    expect(d.kill).not.toHaveBeenCalled()
  })
})

describe('hostIsAdoptable', () => {
  it('never adopts an endpoint nothing answers on', async () => {
    const endpoint = {
      pidPath: '/nonexistent/pty-host-v1.pid',
      socketPath: '/nonexistent/pty-host-v1.sock'
    }
    await expect(hostIsAdoptable(endpoint, async () => false)).resolves.toBe(false)
  })
})

describe('parseSingleLoginwindowPid', () => {
  it('reads the one loginwindow pid', () => {
    expect(parseSingleLoginwindowPid('20328\n')).toBe(20328)
  })

  it('treats two loginwindows for the user as ambiguous', () => {
    expect(parseSingleLoginwindowPid('624\n20328\n')).toBeNull()
  })

  it('treats empty output as no GUI login', () => {
    expect(parseSingleLoginwindowPid('')).toBeNull()
  })
})
