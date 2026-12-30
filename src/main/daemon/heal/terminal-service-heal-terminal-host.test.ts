import { describe, expect, it, vi } from 'vitest'
import { createTerminalServiceHealer } from './terminal-service-heal'
import { fakeDeps, OLD_DAEMON } from './terminal-service-heal.test-fixture'

const INSTALLED_AT_MS = 10_000

function depsWithStarts(daemonStartedAtMs: number, hostStartedAtMs: number | null) {
  const { deps } = fakeDeps()
  deps.readDaemonRecord.mockResolvedValue({
    pid: OLD_DAEMON.pid,
    startedAtMs: daemonStartedAtMs,
    launchNonce: 'nonce-1'
  })
  deps.readTerminalHostStartedAtMs.mockResolvedValue(hostStartedAtMs)
  deps.isOlderThanBundleInstall.mockImplementation(
    async (startedAtMs) => startedAtMs !== null && startedAtMs < INSTALLED_AT_MS
  )
  return deps
}

describe('startup heal of a fresh service that adopted an old terminal host', () => {
  it('heals when the terminal host predates the install, resuming agents from the host start', async () => {
    const deps = depsWithStarts(20_000, 1_000)
    await expect(
      createTerminalServiceHealer(deps).healStaleTerminalServiceAfterStartup()
    ).resolves.toEqual({ status: 'healed', restartedTerminals: 3 })
    expect(deps.restart).toHaveBeenCalledWith(OLD_DAEMON.pid)
    expect(deps.readTerminalHostStartedAtMs).toHaveBeenCalledWith(
      expect.objectContaining({ pid: OLD_DAEMON.pid, launchNonce: 'nonce-1' })
    )
    expect(deps.openResumeWindow).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'heal', startedAtMs: 1_000 })
    )
  })

  it('a heal retried after a mid-reply chat still resumes agents from the host start', async () => {
    const deps = depsWithStarts(20_000, 1_000)
    deps.chatsWorking.mockResolvedValueOnce(true).mockResolvedValue(false)
    deps.sleep.mockImplementation(async () => {})

    await expect(
      createTerminalServiceHealer(deps).healStaleTerminalServiceAfterStartup()
    ).resolves.toEqual({ status: 'skipped', reason: 'chats_working' })

    await vi.waitFor(() =>
      expect(deps.openResumeWindow).toHaveBeenCalledWith(
        expect.objectContaining({ reason: 'heal', startedAtMs: 1_000 })
      )
    )
  })

  it('a deferred startup heal skips once its shells moved to a fresh terminal host', async () => {
    const deps = depsWithStarts(20_000, 1_000)
    deps.chatsWorking.mockResolvedValueOnce(true).mockResolvedValue(false)
    deps.sleep.mockImplementation(async () => {
      deps.readTerminalHostStartedAtMs.mockResolvedValue(30_000)
    })

    await createTerminalServiceHealer(deps).healStaleTerminalServiceAfterStartup()

    await vi.waitFor(() => expect(deps.readTerminalHostStartedAtMs).toHaveBeenCalledTimes(2))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(deps.restart).not.toHaveBeenCalled()
  })

  it('keeps the service when its terminal host also started after the install', async () => {
    const deps = depsWithStarts(20_000, 30_000)
    await expect(
      createTerminalServiceHealer(deps).healStaleTerminalServiceAfterStartup()
    ).resolves.toEqual({ status: 'skipped', reason: 'not_stale' })
    expect(deps.restart).not.toHaveBeenCalled()
  })
})
