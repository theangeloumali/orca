import type {
  TerminalServiceHealResult,
  TerminalServiceHealSkipReason
} from '#shared/terminal/daemon/terminal-service-heal-result'
import { readDaemonPidRecordAsync } from '../endpoint/identity/daemon-endpoint-incarnation'
import type { ParsedDaemonPid } from '../endpoint/identity/daemon-pid-file-parse'
import { restartDaemon } from '../providers/lifecycle/daemon-provider-restart'
import { getCurrentDaemonAdapter } from '../providers/lifecycle/daemon-provider-routing'
import {
  getDaemonEndpointFacts,
  getDaemonProvider
} from '../providers/lifecycle/daemon-provider-state'
import {
  DaemonRestartConflictError,
  type RestartDaemonResult
} from '../providers/lifecycle/daemon-restart-state'
import { openAgentResumeWindow } from '../resume-window/agent-resume-window'
import { isDaemonOlderThanBundleInstall } from './bundle-install-staleness'
import { oldestServiceStart, readTerminalHostStartedAtMs } from './terminal-host-start'
import { runHealRestart } from './heal-restart-in-flight'
import {
  attachedChatWorking,
  chatsMayBeWorking,
  createHealChatWait,
  type HealChatWaitDeps
} from './heal-chat-wait'
import { listProviderRelayInstance } from '../../provider-relay/provider-relay-instance-listing'

export type TerminalServiceHealReason =
  | 'stale_after_update'
  | 'folder_access_denied'
  | 'remote_request'

/** expectedDaemonPid: heal only if that daemon is still the current one. */
export type TerminalServiceHealRequest = {
  expectedDaemonPid?: number
  stillNeeded?: () => boolean
}

type DaemonRecord = Pick<ParsedDaemonPid, 'pid' | 'startedAtMs'> &
  Partial<Pick<ParsedDaemonPid, 'launchNonce'>>

export type TerminalServiceHealDeps = {
  platform: NodeJS.Platform
  now: () => number
  hasLocalDaemon: () => boolean
  readDaemonRecord: () => Promise<DaemonRecord | null>
  isOlderThanBundleInstall: (daemonStartedAtMs: number | null) => Promise<boolean>
  readTerminalHostStartedAtMs: (daemon: DaemonRecord) => Promise<number | null>
  restart: (expectedDaemonPid: number) => Promise<RestartDaemonResult>
  openResumeWindow: typeof openAgentResumeWindow
} & HealChatWaitDeps

const AUTOMATIC_HEAL_INTERVAL_MS = 10 * 60_000
// A retried or looping remote call must not also wipe the replacement service's terminals.
const REMOTE_HEAL_COOLDOWN_MS = 60_000
// A startup that never reaches its check must not hang remote and folder heals forever.
const STARTUP_GATE_TIMEOUT_MS = 30_000

const REAL_DEPS: TerminalServiceHealDeps = {
  platform: process.platform,
  now: Date.now,
  hasLocalDaemon: () => getDaemonProvider() !== null,
  readDaemonRecord: () => readDaemonPidRecordAsync(getDaemonEndpointFacts()?.pidPath ?? null),
  isOlderThanBundleInstall: (daemonStartedAtMs) =>
    isDaemonOlderThanBundleInstall(daemonStartedAtMs),
  readTerminalHostStartedAtMs: (daemon) =>
    readTerminalHostStartedAtMs(
      getDaemonEndpointFacts()?.runtimeDir ?? null,
      daemon.launchNonce ?? null
    ),
  // The expected pid makes restartDaemon refuse to replace a daemon this heal did not inspect.
  restart: (expectedDaemonPid) => restartDaemon({ expectedDaemonPid }),
  openResumeWindow: openAgentResumeWindow,
  sleep: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms).unref()
    }),
  chatsWorking: async () => {
    const provider = getDaemonProvider()
    const client = provider && getCurrentDaemonAdapter(provider).getProviderRelayClient()
    if (!client) {
      return false
    }
    await client.ensureConnected()
    const instance = client.getDaemonIdentity()?.launchNonce
    // Read only: a heal's look must not end relays this build cannot reattach.
    const relays = instance ? await listProviderRelayInstance(client, instance, true, true) : null
    return chatsMayBeWorking(relays ? [...relays.values()] : null, await attachedChatWorking())
  }
}

function skipped(reason: TerminalServiceHealSkipReason): TerminalServiceHealResult {
  return { status: 'skipped', reason }
}

export function createTerminalServiceHealer(deps: TerminalServiceHealDeps = REAL_DEPS) {
  const healedDaemonPids = new Set<number>()
  let lastAutomaticAttemptAtMs: number | null = null
  let lastAttemptAtMs: number | null = null
  let healInFlight = false
  let startupCheck: Promise<TerminalServiceHealResult> | null = null
  let startupGateOpen = false
  const chatWait = createHealChatWait(deps)
  let openStartupGate = (): void => {}
  // Later heals wait for the startup check so one stale service is not restarted twice.
  const startupGate = new Promise<void>((resolve) => {
    openStartupGate = () => {
      startupGateOpen = true
      resolve()
    }
  })

  /** Why a heal for this reason could not run now, judged without reading the pid record. */
  function healBlockedReason(
    reason: TerminalServiceHealReason
  ): TerminalServiceHealSkipReason | null {
    const sinceLast = (at: number | null) => (at === null ? Infinity : deps.now() - at)
    if (deps.platform !== 'darwin') {
      return 'not_macos'
    }
    if (healInFlight) {
      return 'in_flight'
    }
    if (!deps.hasLocalDaemon()) {
      return 'no_service'
    }
    const limited =
      reason === 'remote_request'
        ? sinceLast(lastAttemptAtMs) < REMOTE_HEAL_COOLDOWN_MS
        : sinceLast(lastAutomaticAttemptAtMs) < AUTOMATIC_HEAL_INTERVAL_MS
    return limited ? 'rate_limited' : null
  }

  async function heal(
    reason: TerminalServiceHealReason,
    request: TerminalServiceHealRequest & { record?: DaemonRecord } = {}
  ): Promise<TerminalServiceHealResult> {
    if (deps.platform !== 'darwin') {
      return skipped('not_macos')
    }
    if (reason !== 'stale_after_update' && !startupGateOpen) {
      await Promise.race([startupGate, deps.sleep(STARTUP_GATE_TIMEOUT_MS)])
    }
    const blocked = healBlockedReason(reason)
    if (blocked) {
      return skipped(blocked)
    }
    const automatic = reason !== 'remote_request'
    healInFlight = true
    try {
      const record = request.record ?? (await deps.readDaemonRecord())
      if (record?.startedAtMs == null) {
        return skipped('not_stale')
      }
      if (request.expectedDaemonPid !== undefined && record.pid !== request.expectedDaemonPid) {
        return skipped('service_replaced')
      }
      if (automatic && healedDaemonPids.has(record.pid)) {
        return skipped('rate_limited')
      }
      if (automatic && (await chatWait.stillWorking(record.pid))) {
        // The retry rereads the pid record, so a service replaced meanwhile is skipped.
        chatWait.retryLater(record.pid, () =>
          heal(reason, { expectedDaemonPid: record.pid, stillNeeded: request.stillNeeded })
        )
        return skipped('chats_working')
      }
      // Agents active since the oldest shell resume, including ones in an adopted terminal host.
      const startedAtMs =
        oldestServiceStart(record.startedAtMs, await deps.readTerminalHostStartedAtMs(record)) ??
        record.startedAtMs
      // A deferred startup heal rechecks: its shells may have moved to a fresh host meanwhile.
      if (reason === 'stale_after_update' && !(await deps.isOlderThanBundleInstall(startedAtMs))) {
        return skipped('not_stale')
      }
      if (request.stillNeeded?.() === false) {
        return skipped('not_stale')
      }
      lastAttemptAtMs = deps.now()
      if (automatic) {
        lastAutomaticAttemptAtMs = lastAttemptAtMs
      }
      const { status, killedCount } = await runHealRestart(() => deps.restart(record.pid))
      if (status !== 'restarted') {
        throw new DaemonRestartConflictError(`The terminal service was not replaced: ${status}`)
      }
      healedDaemonPids.add(record.pid)
      deps.openResumeWindow({
        reason: 'heal',
        startedAtMs,
        endedAtMs: deps.now()
      })
      return { status: 'healed', restartedTerminals: killedCount }
    } finally {
      healInFlight = false
    }
  }

  async function checkStaleAfterStartup(): Promise<TerminalServiceHealResult> {
    try {
      const blocked = healBlockedReason('stale_after_update')
      if (blocked) {
        return skipped(blocked)
      }
      const record = await deps.readDaemonRecord()
      if (!record) {
        return skipped('not_stale')
      }
      // A fresh service adopts the old terminal host on relaunch; its shells keep the old denial.
      const startedAtMs = oldestServiceStart(
        record.startedAtMs,
        await deps.readTerminalHostStartedAtMs(record)
      )
      if (!(await deps.isOlderThanBundleInstall(startedAtMs))) {
        return skipped('not_stale')
      }
      return await heal('stale_after_update', { record })
    } finally {
      openStartupGate()
    }
  }

  return {
    healTerminalService: (
      reason: TerminalServiceHealReason,
      request?: TerminalServiceHealRequest
    ) => heal(reason, request),
    healBlockedReason,
    // Startup reports again on every renderer reload; only the first may restart the service.
    healStaleTerminalServiceAfterStartup: () => (startupCheck ??= checkStaleAfterStartup())
  }
}

const defaultHealer = createTerminalServiceHealer()

export function healTerminalService(
  reason: TerminalServiceHealReason,
  request?: TerminalServiceHealRequest
): Promise<TerminalServiceHealResult> {
  return defaultHealer.healTerminalService(reason, request)
}

export function terminalServiceHealBlockedReason(
  reason: TerminalServiceHealReason
): TerminalServiceHealSkipReason | null {
  return defaultHealer.healBlockedReason(reason)
}

/** Call once restored terminals are placed, on every platform: other heals wait up to 30 s for it. */
export function healStaleTerminalServiceAfterStartup(): Promise<TerminalServiceHealResult> {
  return defaultHealer.healStaleTerminalServiceAfterStartup()
}
