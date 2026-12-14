import { resolveDetachedRustPtyHostEndpoint } from '../../pty/rust-pty-host/rust-pty-host-endpoint'
import { readMacosProcessStartedAtMs } from '../endpoint/identity/daemon-process-inspection'
import { readPidFromRecord } from '../launch/daemon-live-handover-gate'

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
  const pid = await readPidFromRecord(resolveDetachedRustPtyHostEndpoint(runtimeDir).pidPath)
  return pid === null ? null : deps.processStartedAtMs(pid)
}
