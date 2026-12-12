import { describe, expect, it, vi } from 'vitest'

async function loadModule() {
  vi.resetModules()
  return import('./fresh-daemon-launch')
}

const PREVIOUS_BOOT_START = 1_000
const LAUNCHED_AT = 5_000_000
const machineRestarted = async () => PREVIOUS_BOOT_START
const machineDidNotRestart = async () => null

describe('fresh daemon launch', () => {
  it('is no reboot before any daemon launched', async () => {
    const { getRebootLaunch } = await loadModule()
    expect(getRebootLaunch()).toBeNull()
  })

  it('is a reboot when the machine restarted and the daemon is new, naming the boot that ended', async () => {
    const { noteDaemonLaunch, getRebootLaunch } = await loadModule()
    await noteDaemonLaunch({}, machineRestarted, () => LAUNCHED_AT)
    expect(getRebootLaunch()).toEqual({
      previousBootStartedAtMs: PREVIOUS_BOOT_START,
      launchedAtMs: LAUNCHED_AT
    })
  })

  it('is no reboot when the daemon is new but the machine did not restart (a crash or SIGKILL)', async () => {
    const { noteDaemonLaunch, getRebootLaunch } = await loadModule()
    await noteDaemonLaunch({}, machineDidNotRestart)
    expect(getRebootLaunch()).toBeNull()
  })

  it('is no reboot when this launch adopted a running daemon, yet still records the boot', async () => {
    const { noteDaemonLaunch, getRebootLaunch } = await loadModule()
    let detected = 0
    await noteDaemonLaunch({ adopted: true }, async () => {
      detected += 1
      return machineRestarted()
    })
    expect(getRebootLaunch()).toBeNull()
    expect(detected).toBe(1)
  })

  it('is no reboot when the daemon is degraded to in-process terminals', async () => {
    const { noteDaemonLaunch, getRebootLaunch } = await loadModule()
    await noteDaemonLaunch({ mode: 'degraded-new-pty-fallback' }, machineRestarted)
    expect(getRebootLaunch()).toBeNull()
  })

  it('is no reboot without a handle', async () => {
    const { noteDaemonLaunch, getRebootLaunch } = await loadModule()
    await noteDaemonLaunch(null, machineRestarted)
    expect(getRebootLaunch()).toBeNull()
  })

  it('keeps the first launch: a later daemon replacement is not a reboot and detects nothing', async () => {
    const { noteDaemonLaunch, getRebootLaunch } = await loadModule()
    await noteDaemonLaunch({ adopted: true }, machineDidNotRestart)
    let detected = 0
    await noteDaemonLaunch({}, async () => {
      detected += 1
      return machineRestarted()
    })
    expect(getRebootLaunch()).toBeNull()
    expect(detected).toBe(0)
  })

  it('lets a concurrent second caller wait for the first launch to settle', async () => {
    const { noteDaemonLaunch, getRebootLaunch } = await loadModule()
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const first = noteDaemonLaunch({}, async () => {
      await gate
      return machineRestarted()
    })
    const second = noteDaemonLaunch({}, machineDidNotRestart)
    release()
    await Promise.all([first, second])
    expect(getRebootLaunch()).not.toBeNull()
  })

  it('is no reboot when detecting fails', async () => {
    const { noteDaemonLaunch, getRebootLaunch } = await loadModule()
    await noteDaemonLaunch({}, async () => {
      throw new Error('boom')
    })
    expect(getRebootLaunch()).toBeNull()
  })
})
