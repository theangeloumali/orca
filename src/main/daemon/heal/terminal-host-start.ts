import { readFile } from 'node:fs/promises'
import { resolveDetachedRustPtyHostEndpoint } from '../../pty/rust-pty-host/rust-pty-host-endpoint'
import { parseDaemonPidFile } from '../endpoint/identity/daemon-pid-file-parse'
import { readMacosProcessStartedAtMs } from '../endpoint/identity/daemon-process-inspection'

// ps reports whole seconds, and the host writes its record only once it is listening.
const HOST_RECORD_TOLERANCE_MS = 5_000

export type TerminalHostStartDeps = {
  processStartedAtMs: (pid: number) => Promise<number | null>
}

const REAL_DEPS: TerminalHostStartDeps = { processStartedAtMs: readMacosProcessStartedAtMs }

/** The shells' age: a fresh service may run on an older adopted terminal host. */
export function oldestServiceStart(
  daemonStartedAtMs: number | null,
  hostStartedAtMs: number | null
): number | null {
  if (hostStartedAtMs === null) {
    return daemonStartedAtMs
  }
  return daemonStartedAtMs === null ? hostStartedAtMs : Math.min(daemonStartedAtMs, hostStartedAtMs)
}

/** orca-terminal-host outlives service restarts, so its shells can predate a fresh service. */
export async function readTerminalHostStartedAtMs(
  runtimeDir: string | null,
  deps: TerminalHostStartDeps = REAL_DEPS
): Promise<number | null> {
  if (!runtimeDir) {
    return null
  }
  const pidPath = resolveDetachedRustPtyHostEndpoint(runtimeDir).pidPath
  const raw = await readFile(pidPath, 'utf8').catch(() => null)
  const record = raw === null ? null : parseDaemonPidFile(raw)
  if (record?.startedAtMs == null) {
    return null
  }
  const liveStartedAtMs = await deps.processStartedAtMs(record.pid)
  // A reused pid names another process; only a start matching the host's own record counts.
  return liveStartedAtMs !== null &&
    Math.abs(liveStartedAtMs - record.startedAtMs) <= HOST_RECORD_TOLERANCE_MS
    ? liveStartedAtMs
    : null
}
