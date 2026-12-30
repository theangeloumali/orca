import { describe, expect, it, vi } from 'vitest'

vi.mock('../providers/lifecycle/daemon-provider-restart', () => ({ restartDaemon: vi.fn() }))

import { restartExitRespawnsPane } from './heal-restart-in-flight'
import { OLD_DAEMON, fakeDeps, startedHealer } from './terminal-service-heal.test-fixture'

describe('healTerminalService around running work', () => {
  it('marks restart exits as panes respawning in place only while the heal restarts', async () => {
    const { deps } = fakeDeps()
    let duringRestart: boolean | null = null
    deps.restart.mockImplementation(async () => {
      duringRestart = restartExitRespawnsPane(true)
      return { status: 'restarted', killedCount: 1 }
    })
    const healer = await startedHealer(deps)

    await healer.healTerminalService('remote_request')

    expect(duringRestart).toBe(true)
    expect(restartExitRespawnsPane(true)).toBe(false)
  })

  it('waits while a chat under the service is mid-reply, then heals once it is idle', async () => {
    const { deps, advance } = fakeDeps()
    deps.chatsWorking.mockResolvedValueOnce(true).mockResolvedValue(false)
    deps.sleep.mockImplementation(async (ms) => advance(ms))
    const healer = await startedHealer(deps)

    await expect(healer.healTerminalService('folder_access_denied')).resolves.toEqual({
      status: 'skipped',
      reason: 'chats_working'
    })
    await vi.waitFor(() => expect(deps.restart).toHaveBeenCalledWith(OLD_DAEMON.pid))
  })

  it('waits when it cannot tell whether a chat is mid-reply', async () => {
    const { deps, advance } = fakeDeps()
    deps.chatsWorking.mockRejectedValueOnce(new Error('listing failed')).mockResolvedValue(false)
    deps.sleep.mockImplementation(async (ms) => advance(ms))
    const healer = await startedHealer(deps)

    await expect(healer.healTerminalService('folder_access_denied')).resolves.toEqual({
      status: 'skipped',
      reason: 'chats_working'
    })
    await vi.waitFor(() => expect(deps.restart).toHaveBeenCalledWith(OLD_DAEMON.pid))
  })

  it('a remote heal does not wait for chats', async () => {
    const { deps } = fakeDeps()
    deps.chatsWorking.mockResolvedValue(true)
    const healer = await startedHealer(deps)

    await expect(healer.healTerminalService('remote_request')).resolves.toMatchObject({
      status: 'healed'
    })
  })

  it('stops waiting for a chat that stays mid-reply past ten minutes', async () => {
    const { deps, advance } = fakeDeps()
    deps.chatsWorking.mockResolvedValue(true)
    deps.sleep.mockImplementation(async (ms) => advance(ms))
    const healer = await startedHealer(deps)

    await healer.healTerminalService('folder_access_denied')

    await vi.waitFor(() => expect(deps.restart).toHaveBeenCalledTimes(1))
    expect(deps.chatsWorking.mock.calls.length).toBeGreaterThan(10)
  })

  it.each([
    ['the denying service is known', { expectedDaemonPid: OLD_DAEMON.pid }],
    ['the denying service was too old to say which one it is', {}]
  ])(
    'a retry skips a service that was replaced while it waited, when %s',
    async (_case, request) => {
      const { deps, advance } = fakeDeps()
      deps.chatsWorking.mockResolvedValueOnce(true).mockResolvedValue(false)
      let retried: (() => void) | null = null
      deps.sleep.mockImplementation(async (ms) => {
        advance(ms)
        deps.readDaemonRecord.mockResolvedValue({ pid: 9999, startedAtMs: 60_000 })
        retried?.()
      })
      const healer = await startedHealer(deps)
      const done = new Promise<void>((resolve) => {
        retried = resolve
      })

      await healer.healTerminalService('folder_access_denied', request)
      await done
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(deps.restart).not.toHaveBeenCalled()
    }
  )

  it('waits its full time in a later heal after the service it waited for was replaced', async () => {
    const { deps, advance } = fakeDeps()
    deps.chatsWorking.mockResolvedValueOnce(true).mockResolvedValue(false)
    deps.sleep.mockImplementation(async (ms) => {
      advance(ms)
      deps.readDaemonRecord.mockResolvedValue({ pid: 9999, startedAtMs: 60_000 })
    })
    const healer = await startedHealer(deps)
    await healer.healTerminalService('folder_access_denied')
    await vi.waitFor(() => expect(deps.sleep).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 0))
    deps.sleep.mockReturnValue(new Promise<void>(() => {}))
    deps.chatsWorking.mockResolvedValue(true)
    advance(11 * 60_000)

    await expect(healer.healTerminalService('folder_access_denied')).resolves.toEqual({
      status: 'skipped',
      reason: 'chats_working'
    })
    expect(deps.restart).not.toHaveBeenCalled()
  })

  it('still heals a replacement that was denied while the old repair waited', async () => {
    const { deps } = fakeDeps()
    const pauses: (() => void)[] = []
    deps.sleep.mockImplementation(() => new Promise<void>((resolve) => pauses.push(resolve)))
    deps.chatsWorking.mockResolvedValue(true)
    const healer = await startedHealer(deps)
    await healer.healTerminalService('folder_access_denied', { expectedDaemonPid: OLD_DAEMON.pid })
    deps.readDaemonRecord.mockResolvedValue({ pid: 9999, startedAtMs: 60_000 })
    await healer.healTerminalService('folder_access_denied', { expectedDaemonPid: 9999 })
    deps.chatsWorking.mockResolvedValue(false)

    pauses[0]?.()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(deps.restart).not.toHaveBeenCalled()

    pauses[1]?.()
    await vi.waitFor(() => expect(deps.restart).toHaveBeenCalledWith(9999))
  })

  it('tries a repair again when it woke up while another one was under way', async () => {
    const { deps } = fakeDeps()
    const pauses: (() => void)[] = []
    deps.sleep.mockImplementation(() => new Promise<void>((resolve) => pauses.push(resolve)))
    deps.chatsWorking.mockResolvedValue(true)
    const healer = await startedHealer(deps)
    await healer.healTerminalService('folder_access_denied', { expectedDaemonPid: OLD_DAEMON.pid })
    deps.readDaemonRecord.mockResolvedValue({ pid: 9999, startedAtMs: 60_000 })
    await healer.healTerminalService('folder_access_denied', { expectedDaemonPid: 9999 })
    deps.chatsWorking.mockResolvedValue(false)

    pauses[0]?.()
    pauses[1]?.()
    await vi.waitFor(() => expect(pauses).toHaveLength(3))
    expect(deps.restart).not.toHaveBeenCalled()

    pauses[2]?.()
    await vi.waitFor(() => expect(deps.restart).toHaveBeenCalledWith(9999))
  })

  it('leaves the service running when it can read its folders again after the wait', async () => {
    const { deps, advance } = fakeDeps()
    deps.chatsWorking.mockResolvedValueOnce(true).mockResolvedValue(false)
    deps.sleep.mockImplementation(async (ms) => advance(ms))
    const stillNeeded = vi.fn(() => false)
    const healer = await startedHealer(deps)

    await healer.healTerminalService('folder_access_denied', {
      expectedDaemonPid: OLD_DAEMON.pid,
      stillNeeded
    })
    await vi.waitFor(() => expect(stillNeeded).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(deps.restart).not.toHaveBeenCalled()
  })

  it('gives a replacement its own full wait for chats', async () => {
    const { deps, advance } = fakeDeps()
    deps.chatsWorking.mockResolvedValue(true)
    const healer = await startedHealer(deps)
    await healer.healTerminalService('folder_access_denied', { expectedDaemonPid: OLD_DAEMON.pid })
    advance(9 * 60_000)
    deps.readDaemonRecord.mockResolvedValue({ pid: 9999, startedAtMs: 60_000 })
    await healer.healTerminalService('folder_access_denied', { expectedDaemonPid: 9999 })
    advance(2 * 60_000)

    await expect(
      healer.healTerminalService('folder_access_denied', { expectedDaemonPid: 9999 })
    ).resolves.toEqual({ status: 'skipped', reason: 'chats_working' })
    expect(deps.restart).not.toHaveBeenCalled()
  })

  it.each([
    ['the chat finished', false],
    ['the wait ran out', true]
  ])(
    'waits its full time again for the same service after %s and it recovered',
    async (_case, chatKeepsWorking) => {
      const { deps, advance } = fakeDeps()
      deps.chatsWorking.mockResolvedValueOnce(true).mockResolvedValue(chatKeepsWorking)
      deps.sleep.mockImplementation(async (ms) => advance(ms))
      const stillNeeded = vi.fn(() => false)
      const request = { expectedDaemonPid: OLD_DAEMON.pid }
      const healer = await startedHealer(deps)
      await healer.healTerminalService('folder_access_denied', { ...request, stillNeeded })
      await vi.waitFor(() => expect(stillNeeded).toHaveBeenCalled())
      await new Promise((resolve) => setTimeout(resolve, 0))
      deps.sleep.mockReturnValue(new Promise<void>(() => {}))
      deps.chatsWorking.mockResolvedValue(true)
      advance(11 * 60_000)

      await expect(healer.healTerminalService('folder_access_denied', request)).resolves.toEqual({
        status: 'skipped',
        reason: 'chats_working'
      })
      expect(deps.restart).not.toHaveBeenCalled()
    }
  )

  it('waits again for chats in a later heal after an earlier wait ran out', async () => {
    const { deps, advance } = fakeDeps()
    deps.chatsWorking.mockResolvedValue(true)
    deps.sleep.mockImplementation(async (ms) => advance(ms))
    const healer = await startedHealer(deps)
    await healer.healTerminalService('folder_access_denied')
    await vi.waitFor(() => expect(deps.restart).toHaveBeenCalledTimes(1))
    deps.readDaemonRecord.mockResolvedValue({ pid: 9999, startedAtMs: 60_000 })
    advance(11 * 60_000)

    await expect(healer.healTerminalService('folder_access_denied')).resolves.toEqual({
      status: 'skipped',
      reason: 'chats_working'
    })
  })
})
