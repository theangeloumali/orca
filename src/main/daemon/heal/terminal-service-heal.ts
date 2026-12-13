import { readDaemonPidRecordAsync } from '../endpoint/identity/daemon-endpoint-incarnation'
import type { ParsedDaemonPid } from '../endpoint/identity/daemon-pid-file-parse'
import { restartDaemon } from '../providers/lifecycle/daemon-provider-restart'
import {
  getDaemonEndpointFacts,
  getDaemonProvider
} from '../providers/lifecycle/daemon-provider-state'
import { openAgentResumeWindow } from '../../runtime/agent-resume/agent-resume-window'
import { isDaemonOlderThanBundleInstall } from './bundle-install-staleness'

export type TerminalServiceHealReason =
  | 'stale_after_update'
  | 'folder_access_denied'
  | 'remote_request'

export type TerminalServiceHealResult =
  | { status: 'healed'; restartedTerminals: number }
  | {
      status: 'skipped'
      reason:
        | 'not_macos'
        | 'not_stale'
        | 'fresh_service_also_denied'
        | 'rate_limited'
        | 'in_flight'
        | 'no_service'
    }

type DaemonRecord = Pick<ParsedDaemonPid, 'pid' | 'startedAtMs'>

export type TerminalServiceHealDeps = {
  platform: NodeJS.Platform
  now: () => number
  hasLocalDaemon: () => boolean
  readDaemonRecord: () => Promise<DaemonRecord | null>
  isOlderThanBundleInstall: (daemonStartedAtMs: number | null) => Promise<boolean>
  restart: (expectedDaemonPid: number) => Promise<{ killedCount: number }>
  openResumeWindow: typeof openAgentResumeWindow
}

const AUTOMATIC_HEAL_INTERVAL_MS = 10 * 60_000

const REAL_DEPS: TerminalServiceHealDeps = {
  platform: process.platform,
  now: Date.now,
  hasLocalDaemon: () => getDaemonProvider() !== null,
  readDaemonRecord: () => readDaemonPidRecordAsync(getDaemonEndpointFacts()?.pidPath ?? null),
  isOlderThanBundleInstall: (daemonStartedAtMs) =>
    isDaemonOlderThanBundleInstall(daemonStartedAtMs),
  // The expected pid makes restartDaemon refuse to replace a daemon this heal did not inspect.
  restart: (expectedDaemonPid) => restartDaemon({ expectedDaemonPid }),
  openResumeWindow: openAgentResumeWindow
}

function skipped(
  reason: Extract<TerminalServiceHealResult, { status: 'skipped' }>['reason']
): TerminalServiceHealResult {
  return { status: 'skipped', reason }
}

export function createTerminalServiceHealer(deps: TerminalServiceHealDeps = REAL_DEPS) {
  const healedDaemonPids = new Set<number>()
  let lastAutomaticAttemptAtMs: number | null = null
  let healInFlight = false
  let openStartupGate = (): void => {}
  // Later heals wait for the startup heal so their window cannot replace the reboot window.
  const startupGate = new Promise<void>((resolve) => {
    openStartupGate = resolve
  })

  async function heal(
    reason: TerminalServiceHealReason,
    inspectedRecord?: DaemonRecord | null
  ): Promise<TerminalServiceHealResult> {
    const automatic = reason !== 'remote_request'
    if (automatic && deps.platform !== 'darwin') {
      return skipped('not_macos')
    }
    if (reason !== 'stale_after_update') {
      await startupGate
    }
    if (healInFlight) {
      return skipped('in_flight')
    }
    if (!deps.hasLocalDaemon()) {
      return skipped('no_service')
    }
    if (
      automatic &&
      lastAutomaticAttemptAtMs !== null &&
      deps.now() - lastAutomaticAttemptAtMs < AUTOMATIC_HEAL_INTERVAL_MS
    ) {
      return skipped('rate_limited')
    }
    healInFlight = true
    try {
      const record = inspectedRecord ?? (await deps.readDaemonRecord())
      if (record?.startedAtMs == null) {
        return skipped('not_stale')
      }
      if (automatic && healedDaemonPids.has(record.pid)) {
        return skipped('rate_limited')
      }
      if (automatic) {
        lastAutomaticAttemptAtMs = deps.now()
      }
      const { killedCount } = await deps.restart(record.pid)
      healedDaemonPids.add(record.pid)
      deps.openResumeWindow({
        reason: 'heal',
        startedAtMs: record.startedAtMs,
        endedAtMs: deps.now()
      })
      return { status: 'healed', restartedTerminals: killedCount }
    } finally {
      healInFlight = false
    }
  }

  async function healStaleTerminalServiceAfterStartup(): Promise<TerminalServiceHealResult> {
    try {
      if (deps.platform !== 'darwin') {
        return skipped('not_macos')
      }
      if (!deps.hasLocalDaemon()) {
        return skipped('no_service')
      }
      const record = await deps.readDaemonRecord()
      if (!record || !(await deps.isOlderThanBundleInstall(record.startedAtMs))) {
        return skipped('not_stale')
      }
      return await heal('stale_after_update', record)
    } finally {
      openStartupGate()
    }
  }

  return {
    healTerminalService: (reason: TerminalServiceHealReason) => heal(reason),
    healStaleTerminalServiceAfterStartup
  }
}

const defaultHealer = createTerminalServiceHealer()

/** Must run on every platform: folder-denial and remote heals wait until it has. */
export function healTerminalService(
  reason: TerminalServiceHealReason
): Promise<TerminalServiceHealResult> {
  return defaultHealer.healTerminalService(reason)
}

/** Run once after restored terminals are placed; heals a service started before this bundle was installed. */
export function healStaleTerminalServiceAfterStartup(): Promise<TerminalServiceHealResult> {
  return defaultHealer.healStaleTerminalServiceAfterStartup()
}
