import { homedir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../telemetry/client', () => ({ track: vi.fn() }))
vi.mock('../permissions/directory-enumeration-probe', () => ({
  enumerateDirectoryOnce: vi.fn(async () => 'ok')
}))
vi.mock('../permissions/daemon-folder-access-mismatch', () => ({
  clearDaemonFolderAccessMismatch: vi.fn(),
  recordDaemonFolderAccessMismatch: vi.fn()
}))
vi.mock('../permissions/tcc-denial-capture', () => ({
  noteHelperFolderReadable: vi.fn(),
  prepareTccDenialCapture: vi.fn(async () => null),
  releaseTccDenialCapture: vi.fn(),
  runTccDenialCapture: vi.fn(async () => undefined)
}))
vi.mock('../endpoint/identity/daemon-endpoint-incarnation', () => ({
  readDaemonPidRecordAsync: vi.fn(async () => null)
}))

import { readDaemonPidRecordAsync } from '../endpoint/identity/daemon-endpoint-incarnation'
import { enumerateDirectoryOnce } from '../permissions/directory-enumeration-probe'
import { recordDaemonFolderAccessMismatch } from '../permissions/daemon-folder-access-mismatch'
import {
  installFolderDenialHealer,
  reportDaemonPtyCwdVerdict
} from './daemon-adoption-telemetry-event'

const healTerminalServiceOnFolderDenial = vi.fn<Parameters<typeof installFolderDenialHealer>[0]>(
  async () => ({ status: 'skipped' })
)

const DENIED_CWD = '/tmp/orca-heal-denied'
const realPlatform = process.platform

const daemonRecord = (pid: number) => ({
  pid,
  startedAtMs: 1,
  entryPath: null,
  appVersion: null,
  launchNonce: null,
  linuxStartTicks: null,
  bootId: null,
  spawnerExecPath: null,
  cgroupUnit: null
})

describe('reportDaemonPtyCwdVerdict folder-denial heal', () => {
  beforeEach(() => {
    Object.defineProperty(process, 'platform', { value: 'darwin' })
    installFolderDenialHealer(healTerminalServiceOnFolderDenial)
  })
  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: realPlatform })
    vi.clearAllMocks()
  })

  it('starts a heal right after recording a diverged denial', async () => {
    await reportDaemonPtyCwdVerdict({
      cwd: DENIED_CWD,
      cwdReadableByDaemon: false,
      pidPath: null,
      daemonIdentity: null
    })
    expect(recordDaemonFolderAccessMismatch).toHaveBeenCalledWith(null, DENIED_CWD)
    expect(healTerminalServiceOnFolderDenial).toHaveBeenCalledWith(
      DENIED_CWD,
      undefined,
      expect.any(Function)
    )
  })

  it('names the denying daemon so a heal never replaces a newer one', async () => {
    await reportDaemonPtyCwdVerdict({
      cwd: DENIED_CWD,
      cwdReadableByDaemon: false,
      pidPath: null,
      daemonIdentity: { pid: 4242, startedAtMs: 1, launchNonce: 'nonce' }
    })
    expect(healTerminalServiceOnFolderDenial).toHaveBeenCalledWith(
      DENIED_CWD,
      4242,
      expect.any(Function)
    )
  })

  it('names the service that was running at the denial when it is too old to identify itself', async () => {
    vi.mocked(readDaemonPidRecordAsync).mockResolvedValue(daemonRecord(4242))
    vi.mocked(enumerateDirectoryOnce).mockImplementationOnce(async () => {
      vi.mocked(readDaemonPidRecordAsync).mockResolvedValue(daemonRecord(9999))
      return 'ok'
    })
    await reportDaemonPtyCwdVerdict({
      cwd: DENIED_CWD,
      cwdReadableByDaemon: false,
      pidPath: '/tmp/orca-heal-daemon.pid',
      daemonIdentity: null
    })
    vi.mocked(readDaemonPidRecordAsync).mockResolvedValue(null)
    expect(healTerminalServiceOnFolderDenial).toHaveBeenCalledWith(
      DENIED_CWD,
      4242,
      expect.any(Function)
    )
  })

  it('tells the heal when the same service can read every denied folder again', async () => {
    const daemonIdentity = { pid: 5151, startedAtMs: 1, launchNonce: 'recovers' }
    const report = (folder: string, cwdReadableByDaemon: boolean) =>
      reportDaemonPtyCwdVerdict({
        cwd: join(homedir(), folder, 'project'),
        cwdReadableByDaemon,
        pidPath: null,
        daemonIdentity
      })
    await report('Documents', false)
    await report('Downloads', false)
    const isStillDenied = healTerminalServiceOnFolderDenial.mock.calls[0]?.[2]
    expect(isStillDenied?.()).toBe(true)

    await report('Documents', true)
    expect(isStillDenied?.()).toBe(true)

    await report('Downloads', true)
    expect(isStillDenied?.()).toBe(false)
  })

  it('keeps a denied folder outside the protected ones denied until that folder is readable', async () => {
    const report = (cwd: string, cwdReadableByDaemon: boolean) =>
      reportDaemonPtyCwdVerdict({
        cwd,
        cwdReadableByDaemon,
        pidPath: null,
        daemonIdentity: { pid: 6161, startedAtMs: 1, launchNonce: 'volume' }
      })
    await report('/Volumes/NAS/project', false)
    const isStillDenied = healTerminalServiceOnFolderDenial.mock.calls[0]?.[2]

    await report('/tmp', true)
    expect(isStillDenied?.()).toBe(true)

    await report('/Volumes/NAS/project', true)
    expect(isStillDenied?.()).toBe(false)
  })

  it.each([
    ['still heals when an unrelated folder', '/tmp', 1],
    ['does not heal when the same folder', '/Volumes/NAS/project', 0]
  ])(
    '%s is readable while the denial is being checked',
    async (_case, readableCwd, expectedHeals) => {
      const report = (cwd: string, cwdReadableByDaemon: boolean) =>
        reportDaemonPtyCwdVerdict({
          cwd,
          cwdReadableByDaemon,
          pidPath: null,
          daemonIdentity: { pid: 8181, startedAtMs: 1, launchNonce: 'checking' }
        })
      vi.mocked(enumerateDirectoryOnce).mockImplementationOnce(async () => {
        await report(readableCwd, true)
        return 'ok'
      })
      await report('/Volumes/NAS/project', false)
      expect(healTerminalServiceOnFolderDenial).toHaveBeenCalledTimes(expectedHeals)
    }
  )

  it('notices the recovery of a service whose denial came without its identity', async () => {
    vi.mocked(readDaemonPidRecordAsync).mockResolvedValueOnce(daemonRecord(7171))
    const report = (cwdReadableByDaemon: boolean, launchNonce: string | null) =>
      reportDaemonPtyCwdVerdict({
        cwd: DENIED_CWD,
        cwdReadableByDaemon,
        pidPath: '/tmp/orca-heal-daemon.pid',
        daemonIdentity: launchNonce ? { pid: 7171, startedAtMs: 1, launchNonce } : null
      })
    await report(false, null)
    const isStillDenied = healTerminalServiceOnFolderDenial.mock.calls[0]?.[2]
    expect(isStillDenied?.()).toBe(true)

    await report(true, 'reconnected')
    expect(isStillDenied?.()).toBe(false)
  })

  it('does not heal when the daemon could read the folder', async () => {
    await reportDaemonPtyCwdVerdict({
      cwd: DENIED_CWD,
      cwdReadableByDaemon: true,
      pidPath: null,
      daemonIdentity: null
    })
    expect(healTerminalServiceOnFolderDenial).not.toHaveBeenCalled()
  })

  it('logs instead of failing the verdict when the heal rejects', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(healTerminalServiceOnFolderDenial).mockRejectedValueOnce(new Error('restart failed'))
    await reportDaemonPtyCwdVerdict({
      cwd: DENIED_CWD,
      cwdReadableByDaemon: false,
      pidPath: null,
      daemonIdentity: null
    })
    await vi.waitFor(() => expect(warn).toHaveBeenCalled())
    warn.mockRestore()
  })
})
