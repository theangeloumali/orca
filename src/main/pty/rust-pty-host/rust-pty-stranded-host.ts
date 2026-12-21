import { runProcess } from '@orca/process-host'
import { readFile } from 'node:fs/promises'
import { getPsProcessIdentityAsync } from '../../daemon/endpoint/identity/daemon-process-identity-query'

export type StrandedHostProbe = {
  readHostPid: () => Promise<number | null>
  findLoginwindowPid: () => Promise<number | null>
  readStartedAtMs: (pid: number) => Promise<number | null>
  kill: (pid: number) => void
}

/**
 * A host that predates the user's loginwindow lives in a dead audit session: login(1) through it prints
 * "Login incorrect". SIGKILL, not an orderly stop, so its sessions stay unclean and cold-restore their scrollback.
 */
export async function retireHostFromEarlierLoginSession(
  probe: StrandedHostProbe
): Promise<number | null> {
  const [hostPid, loginwindowPid] = await Promise.all([
    probe.readHostPid(),
    probe.findLoginwindowPid()
  ])
  if (hostPid === null || loginwindowPid === null) {
    return null
  }
  const [hostStartedAtMs, loginStartedAtMs] = await Promise.all([
    probe.readStartedAtMs(hostPid),
    probe.readStartedAtMs(loginwindowPid)
  ])
  if (
    hostStartedAtMs === null ||
    loginStartedAtMs === null ||
    hostStartedAtMs >= loginStartedAtMs
  ) {
    return null
  }
  probe.kill(hostPid)
  return hostPid
}

async function readHostPidFile(pidPath: string): Promise<number | null> {
  try {
    const parsed: unknown = JSON.parse(await readFile(pidPath, 'utf8'))
    return typeof parsed === 'object' &&
      parsed !== null &&
      'pid' in parsed &&
      typeof parsed.pid === 'number'
      ? parsed.pid
      : null
  } catch {
    return null
  }
}

// Two loginwindows for one user leave "the current login" ambiguous, so neither counts.
export function parseSingleLoginwindowPid(pgrepOutput: string): number | null {
  const pids = pgrepOutput.split('\n').filter((line) => line.trim() !== '')
  const pid = pids.length === 1 ? Number.parseInt(pids[0] ?? '', 10) : Number.NaN
  return Number.isInteger(pid) && pid > 0 ? pid : null
}

async function findUserLoginwindowPid(): Promise<number | null> {
  try {
    const result = await runProcess({
      program: 'pgrep',
      // loginwindow's real uid is root; -u matches the effective uid, which is the user's.
      args: ['-x', '-u', String(process.getuid?.() ?? -1), 'loginwindow'],
      timeoutMs: 2_000,
      maxOutputBytes: 1_024
    })
    return result.code === 0 ? parseSingleLoginwindowPid(result.stdout) : null
  } catch {
    return null
  }
}

// A stale pid file can name a reused pid; only a process that is the terminal host may be killed.
async function readLiveHostPid(pidPath: string): Promise<number | null> {
  const pid = await readHostPidFile(pidPath)
  if (pid === null) {
    return null
  }
  const identity = await getPsProcessIdentityAsync(pid)
  return identity?.commandLine.includes('orca-terminal-host') ? pid : null
}

function macStrandedHostProbe(pidPath: string): StrandedHostProbe {
  return {
    readHostPid: () => readLiveHostPid(pidPath),
    findLoginwindowPid: findUserLoginwindowPid,
    readStartedAtMs: async (pid) => (await getPsProcessIdentityAsync(pid))?.startedAtMs ?? null,
    kill: (pid) => process.kill(pid, 'SIGKILL')
  }
}

const RETIRED_HOST_RELEASE_MS = 5_000

// A live host is adopted, except on macOS one left from an earlier GUI login, which is retired instead.
export async function hostIsAdoptable(
  endpoint: { pidPath: string; socketPath: string },
  isReachable: (socketPath: string) => Promise<boolean>
): Promise<boolean> {
  if (!(await isReachable(endpoint.socketPath))) {
    return false
  }
  if (process.platform !== 'darwin') {
    return true
  }
  const retiredPid = await retireHostFromEarlierLoginSession(
    macStrandedHostProbe(endpoint.pidPath)
  ).catch(() => null)
  if (retiredPid === null) {
    return true
  }
  console.warn(
    `[rust-pty-host] Retired orca-terminal-host ${retiredPid} left from an earlier login session`
  )
  const deadline = Date.now() + RETIRED_HOST_RELEASE_MS
  while (Date.now() < deadline) {
    if (!(await isReachable(endpoint.socketPath))) {
      return false
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  // Something still answers: spawning beside it would race for the socket, so adopt it as before.
  return true
}
