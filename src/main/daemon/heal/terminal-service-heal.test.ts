import { describe, expect, it, vi } from 'vitest'

vi.mock('../providers/lifecycle/daemon-provider-restart', () => ({ restartDaemon: vi.fn() }))

import { createTerminalServiceHealer, type TerminalServiceHealDeps } from './terminal-service-heal'

const TEN_MINUTES_MS = 10 * 60_000
const OLD_DAEMON = { pid: 4242, startedAtMs: 1_000 }

function fakeDeps(
  overrides: Partial<Pick<TerminalServiceHealDeps, 'platform' | 'hasLocalDaemon'>> = {}
) {
  let nowMs = 50_000
  const deps = {
    platform: overrides.platform ?? 'darwin',
    now: () => nowMs,
    hasLocalDaemon: overrides.hasLocalDaemon ?? (() => true),
    readDaemonRecord: vi.fn<TerminalServiceHealDeps['readDaemonRecord']>(async () => OLD_DAEMON),
    isOlderThanBundleInstall: vi.fn<TerminalServiceHealDeps['isOlderThanBundleInstall']>(
      async () => true
    ),
    restart: vi.fn<TerminalServiceHealDeps['restart']>(async () => ({ killedCount: 3 })),
    openResumeWindow: vi.fn<TerminalServiceHealDeps['openResumeWindow']>(),
    sleep: vi.fn<TerminalServiceHealDeps['sleep']>(() => new Promise<void>(() => {}))
  } satisfies TerminalServiceHealDeps
  const advance = (ms: number) => {
    nowMs += ms
  }
  return { deps, advance }
}

/** The startup heal opens the gate other heals wait behind; most tests start past it. */
async function startedHealer(deps: TerminalServiceHealDeps) {
  const healer = createTerminalServiceHealer(deps)
  vi.mocked(deps.isOlderThanBundleInstall).mockResolvedValueOnce(false)
  await healer.healStaleTerminalServiceAfterStartup()
  return healer
}

describe('healTerminalService', () => {
  it('replaces the inspected daemon and opens a heal window from its start time', async () => {
    const { deps, advance } = fakeDeps()
    deps.restart.mockImplementation(async () => {
      advance(2_000)
      return { killedCount: 3 }
    })
    const healer = await startedHealer(deps)

    await expect(healer.healTerminalService('folder_access_denied')).resolves.toEqual({
      status: 'healed',
      restartedTerminals: 3
    })
    expect(deps.restart).toHaveBeenCalledWith(OLD_DAEMON.pid)
    expect(deps.openResumeWindow).toHaveBeenCalledWith({
      reason: 'heal',
      startedAtMs: OLD_DAEMON.startedAtMs,
      endedAtMs: 52_000
    })
  })

  it('skips every reason off macOS, a remote request too', async () => {
    const { deps } = fakeDeps({ platform: 'linux' })
    const healer = await startedHealer(deps)
    for (const reason of [
      'folder_access_denied',
      'stale_after_update',
      'remote_request'
    ] as const) {
      await expect(healer.healTerminalService(reason)).resolves.toEqual({
        status: 'skipped',
        reason: 'not_macos'
      })
    }
    expect(deps.restart).not.toHaveBeenCalled()
  })

  it('skips every reason when this host runs no local terminal daemon', async () => {
    const { deps } = fakeDeps({ hasLocalDaemon: () => false })
    const healer = await startedHealer(deps)
    for (const reason of ['folder_access_denied', 'remote_request'] as const) {
      await expect(healer.healTerminalService(reason)).resolves.toEqual({
        status: 'skipped',
        reason: 'no_service'
      })
    }
    expect(deps.restart).not.toHaveBeenCalled()
  })

  it('never heals blind when the pid record is missing or has no start time', async () => {
    const { deps } = fakeDeps()
    const healer = await startedHealer(deps)
    deps.readDaemonRecord.mockResolvedValueOnce(null)
    await expect(healer.healTerminalService('remote_request')).resolves.toEqual({
      status: 'skipped',
      reason: 'not_stale'
    })
    deps.readDaemonRecord.mockResolvedValueOnce({ pid: 7, startedAtMs: null })
    await expect(healer.healTerminalService('remote_request')).resolves.toEqual({
      status: 'skipped',
      reason: 'not_stale'
    })
    expect(deps.restart).not.toHaveBeenCalled()
  })

  it('allows at most one automatic heal per 10 minutes', async () => {
    const { deps, advance } = fakeDeps()
    const healer = await startedHealer(deps)
    await healer.healTerminalService('folder_access_denied')

    deps.readDaemonRecord.mockResolvedValue({ pid: 5151, startedAtMs: 60_000 })
    advance(TEN_MINUTES_MS - 1)
    await expect(healer.healTerminalService('folder_access_denied')).resolves.toEqual({
      status: 'skipped',
      reason: 'rate_limited'
    })
    advance(1)
    await expect(healer.healTerminalService('folder_access_denied')).resolves.toMatchObject({
      status: 'healed'
    })
    expect(deps.restart).toHaveBeenCalledTimes(2)
  })

  it('heals a daemon pid automatically only once', async () => {
    const { deps, advance } = fakeDeps()
    const healer = await startedHealer(deps)
    await healer.healTerminalService('folder_access_denied')
    advance(TEN_MINUTES_MS * 3)
    await expect(healer.healTerminalService('folder_access_denied')).resolves.toEqual({
      status: 'skipped',
      reason: 'rate_limited'
    })
    expect(deps.restart).toHaveBeenCalledTimes(1)
  })

  it('refuses a remote request within a minute of any heal, then bypasses the automatic bounds', async () => {
    const { deps, advance } = fakeDeps()
    const healer = await startedHealer(deps)
    await healer.healTerminalService('folder_access_denied')
    await expect(healer.healTerminalService('remote_request')).resolves.toEqual({
      status: 'skipped',
      reason: 'rate_limited'
    })
    advance(60_000)
    await expect(healer.healTerminalService('remote_request')).resolves.toMatchObject({
      status: 'healed'
    })
    await expect(healer.healTerminalService('remote_request')).resolves.toEqual({
      status: 'skipped',
      reason: 'rate_limited'
    })
    expect(deps.restart).toHaveBeenCalledTimes(2)
  })

  it('skips a folder-denial heal once the denying service was already replaced', async () => {
    const { deps } = fakeDeps()
    const healer = await startedHealer(deps)
    await expect(
      healer.healTerminalService('folder_access_denied', { expectedDaemonPid: OLD_DAEMON.pid + 1 })
    ).resolves.toEqual({ status: 'skipped', reason: 'service_replaced' })
    await expect(
      healer.healTerminalService('folder_access_denied', { expectedDaemonPid: OLD_DAEMON.pid })
    ).resolves.toMatchObject({ status: 'healed' })
    expect(deps.restart).toHaveBeenCalledTimes(1)
  })

  it('reports, without waiting, why a heal could not run now', async () => {
    const { deps } = fakeDeps()
    const healer = await startedHealer(deps)
    expect(healer.healBlockedReason('folder_access_denied')).toBeNull()
    await healer.healTerminalService('folder_access_denied')
    expect(healer.healBlockedReason('folder_access_denied')).toBe('rate_limited')
    expect(healer.healBlockedReason('remote_request')).toBe('rate_limited')
    const linux = createTerminalServiceHealer(fakeDeps({ platform: 'linux' }).deps)
    expect(linux.healBlockedReason('remote_request')).toBe('not_macos')
  })

  it('runs one restart for concurrent calls; the rest report in_flight', async () => {
    let finishRestart = (): void => {}
    const { deps } = fakeDeps()
    deps.restart.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishRestart = () => resolve({ killedCount: 1 })
        })
    )
    const healer = await startedHealer(deps)
    const first = healer.healTerminalService('folder_access_denied')
    const second = healer.healTerminalService('folder_access_denied')
    const remote = healer.healTerminalService('remote_request')
    await expect(second).resolves.toEqual({ status: 'skipped', reason: 'in_flight' })
    await expect(remote).resolves.toEqual({ status: 'skipped', reason: 'in_flight' })
    await vi.waitFor(() => expect(deps.restart).toHaveBeenCalledTimes(1))
    finishRestart()
    await expect(first).resolves.toEqual({ status: 'healed', restartedTerminals: 1 })
  })

  it('does not count a failed restart, clears in-flight, and retries after the bound', async () => {
    const { deps, advance } = fakeDeps()
    deps.restart.mockRejectedValueOnce(new Error('spawn failed'))
    const healer = await startedHealer(deps)

    await expect(healer.healTerminalService('folder_access_denied')).rejects.toThrow('spawn failed')
    expect(deps.openResumeWindow).not.toHaveBeenCalled()
    await expect(healer.healTerminalService('folder_access_denied')).resolves.toEqual({
      status: 'skipped',
      reason: 'rate_limited'
    })
    advance(TEN_MINUTES_MS)
    await expect(healer.healTerminalService('folder_access_denied')).resolves.toMatchObject({
      status: 'healed'
    })
    expect(deps.restart).toHaveBeenLastCalledWith(OLD_DAEMON.pid)
  })
})

describe('healStaleTerminalServiceAfterStartup', () => {
  it('heals a daemon that started before this bundle was installed', async () => {
    const { deps } = fakeDeps()
    const healer = createTerminalServiceHealer(deps)
    await expect(healer.healStaleTerminalServiceAfterStartup()).resolves.toEqual({
      status: 'healed',
      restartedTerminals: 3
    })
    expect(deps.isOlderThanBundleInstall).toHaveBeenCalledWith(OLD_DAEMON.startedAtMs)
    expect(deps.restart).toHaveBeenCalledWith(OLD_DAEMON.pid)
    expect(deps.readDaemonRecord).toHaveBeenCalledTimes(1)
  })

  it('skips a daemon that is not older than the bundle', async () => {
    const { deps } = fakeDeps()
    deps.isOlderThanBundleInstall.mockResolvedValue(false)
    const healer = createTerminalServiceHealer(deps)
    await expect(healer.healStaleTerminalServiceAfterStartup()).resolves.toEqual({
      status: 'skipped',
      reason: 'not_stale'
    })
    expect(deps.restart).not.toHaveBeenCalled()
  })

  it('skips off macOS and without a local daemon', async () => {
    const linux = fakeDeps({ platform: 'linux' }).deps
    await expect(
      createTerminalServiceHealer(linux).healStaleTerminalServiceAfterStartup()
    ).resolves.toEqual({ status: 'skipped', reason: 'not_macos' })

    const remoteOnly = fakeDeps({ hasLocalDaemon: () => false }).deps
    await expect(
      createTerminalServiceHealer(remoteOnly).healStaleTerminalServiceAfterStartup()
    ).resolves.toEqual({ status: 'skipped', reason: 'no_service' })
  })

  it('holds a folder-denial heal until the startup heal has run, so one window opens', async () => {
    const { deps } = fakeDeps()
    const healer = createTerminalServiceHealer(deps)
    const earlyDenial = healer.healTerminalService('folder_access_denied')
    await Promise.resolve()
    expect(deps.restart).not.toHaveBeenCalled()

    await expect(healer.healStaleTerminalServiceAfterStartup()).resolves.toMatchObject({
      status: 'healed'
    })
    await expect(earlyDenial).resolves.toEqual({ status: 'skipped', reason: 'rate_limited' })
    expect(deps.openResumeWindow).toHaveBeenCalledTimes(1)
  })

  it('runs the startup check once per process, however often startup reports', async () => {
    const { deps } = fakeDeps()
    const healer = createTerminalServiceHealer(deps)
    const first = await healer.healStaleTerminalServiceAfterStartup()
    await expect(healer.healStaleTerminalServiceAfterStartup()).resolves.toBe(first)
    expect(deps.readDaemonRecord).toHaveBeenCalledTimes(1)
    expect(deps.restart).toHaveBeenCalledTimes(1)
  })

  it('starts no gate timer once the startup check has run', async () => {
    const { deps } = fakeDeps()
    const healer = await startedHealer(deps)
    await healer.healTerminalService('remote_request')
    expect(deps.sleep).not.toHaveBeenCalled()
  })

  it('stops holding other heals 30 s after start when the startup check never runs', async () => {
    const { deps } = fakeDeps()
    deps.sleep.mockResolvedValue(undefined)
    const healer = createTerminalServiceHealer(deps)
    await expect(healer.healTerminalService('remote_request')).resolves.toMatchObject({
      status: 'healed'
    })
    expect(deps.sleep).toHaveBeenCalledWith(30_000)
  })

  it('lets a held folder-denial heal run once a fresh-enough daemon passed the startup check', async () => {
    const { deps } = fakeDeps()
    deps.isOlderThanBundleInstall.mockResolvedValue(false)
    const healer = createTerminalServiceHealer(deps)
    const earlyDenial = healer.healTerminalService('folder_access_denied')
    await healer.healStaleTerminalServiceAfterStartup()
    await expect(earlyDenial).resolves.toMatchObject({ status: 'healed' })
    expect(deps.restart).toHaveBeenCalledTimes(1)
  })
})
