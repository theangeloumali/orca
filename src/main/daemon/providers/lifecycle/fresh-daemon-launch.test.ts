import { describe, expect, it, vi } from 'vitest'

async function loadModule() {
  vi.resetModules()
  const launch = await import('./fresh-daemon-launch')
  const { getAgentResumeWindow } = await import('../../../runtime/agent-resume/agent-resume-window')
  return { ...launch, getRebootWindow: getAgentResumeWindow }
}

const PREVIOUS_BOOT_START = 1_000
const LAUNCHED_AT = 5_000_000
const machineRestarted = async () => PREVIOUS_BOOT_START
const machineDidNotRestart = async () => null

describe('fresh daemon launch', () => {
  it('is no reboot before any daemon launched', async () => {
    const { getRebootWindow } = await loadModule()
    expect(getRebootWindow()).toBeNull()
  })

  it('is a reboot when the machine restarted and the daemon is new, naming the boot that ended', async () => {
    const { noteDaemonLaunch, getRebootWindow } = await loadModule()
    await noteDaemonLaunch({}, machineRestarted, () => LAUNCHED_AT)
    expect(getRebootWindow()).toMatchObject({
      reason: 'reboot',
      startedAtMs: PREVIOUS_BOOT_START,
      endedAtMs: LAUNCHED_AT
    })
  })

  it('is no reboot when the daemon is new but the machine did not restart (a crash or SIGKILL)', async () => {
    const { noteDaemonLaunch, getRebootWindow } = await loadModule()
    await noteDaemonLaunch({}, machineDidNotRestart)
    expect(getRebootWindow()).toBeNull()
  })

  it('is no reboot when this launch adopted a running daemon, yet still records the boot', async () => {
    const { noteDaemonLaunch, getRebootWindow } = await loadModule()
    let detected = 0
    await noteDaemonLaunch({ adopted: true }, async () => {
      detected += 1
      return machineRestarted()
    })
    expect(getRebootWindow()).toBeNull()
    expect(detected).toBe(1)
  })

  it('is no reboot when the daemon is degraded to in-process terminals', async () => {
    const { noteDaemonLaunch, getRebootWindow } = await loadModule()
    await noteDaemonLaunch({ mode: 'degraded-new-pty-fallback' }, machineRestarted)
    expect(getRebootWindow()).toBeNull()
  })

  it('is no reboot without a handle', async () => {
    const { noteDaemonLaunch, getRebootWindow } = await loadModule()
    await noteDaemonLaunch(null, machineRestarted)
    expect(getRebootWindow()).toBeNull()
  })

  it('keeps the first launch: a later daemon replacement is not a reboot and detects nothing', async () => {
    const { noteDaemonLaunch, getRebootWindow } = await loadModule()
    await noteDaemonLaunch({ adopted: true }, machineDidNotRestart)
    let detected = 0
    await noteDaemonLaunch({}, async () => {
      detected += 1
      return machineRestarted()
    })
    expect(getRebootWindow()).toBeNull()
    expect(detected).toBe(0)
  })

  it('lets a concurrent second caller wait for the first launch to settle', async () => {
    const { noteDaemonLaunch, getRebootWindow } = await loadModule()
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const first = noteDaemonLaunch({}, async () => {
      await gate
      return machineRestarted()
    })
    const second = noteDaemonLaunch({}, machineDidNotRestart)
    release()
    await Promise.all([first, second])
    expect(getRebootWindow()).not.toBeNull()
  })

  it('is no reboot when detecting fails', async () => {
    const { noteDaemonLaunch, getRebootWindow } = await loadModule()
    await noteDaemonLaunch({}, async () => {
      throw new Error('boom')
    })
    expect(getRebootWindow()).toBeNull()
  })
})
