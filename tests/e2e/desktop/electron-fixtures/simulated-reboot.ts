// Ends a test's own Orca the way the machine would: a reboot ends the daemon cleanly, a crash does not.
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { expect, type ElectronApplication } from '@stablyai/playwright-test'
import {
  closeElectronAppForE2E,
  hasPidExited,
  killPid,
  readDaemonPidFiles,
  readPosixDescendantPids
} from './electron-process-shutdown'

const RESPAWN_QUIET_MS = 2_000

/** The pid plus every descendant, read before anything dies so nothing is reparented out of reach. */
function processTree(rootPid: number): number[] {
  return [rootPid, ...readPosixDescendantPids(rootPid)]
}

/** Daemons whose pid record lives in this test's user data dir, so no other Orca's daemon is ever matched. */
function daemonsOf(userDataDir: string): number[] {
  const pidRecordFlag = `--pid-record ${path.join(userDataDir, 'daemon')}${path.sep}`
  return execFileSync('ps', ['-eo', 'pid=,command='], { encoding: 'utf8' })
    .split('\n')
    .filter((line) => line.includes(pidRecordFlag))
    .map((line) => Number.parseInt(line.trim(), 10))
    .filter(Number.isInteger)
}

async function readDaemonsOnceSettled(userDataDir: string): Promise<number[]> {
  let daemons = daemonsOf(userDataDir)
  let unchangedSince = Date.now()
  await expect
    .poll(
      () => {
        const current = daemonsOf(userDataDir)
        if (current.join() !== daemons.join()) {
          daemons = current
          unchangedSince = Date.now()
        }
        return Date.now() - unchangedSince
      },
      { timeout: 20_000, message: 'test-owned daemons kept respawning' }
    )
    .toBeGreaterThanOrEqual(RESPAWN_QUIET_MS)
  return daemons
}

function signalAll(pids: Iterable<number>, signal: NodeJS.Signals): void {
  for (const pid of pids) {
    killPid(pid, signal)
  }
}

/** A SIGKILLed process stuck in the kernel (state U, such as a hung system lsof) can never run again. */
function isStuckInKernel(pid: number): boolean {
  try {
    return execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' })
      .trim()
      .startsWith('U')
  } catch {
    return false
  }
}

async function waitUntilDead(pids: Iterable<number>, message: string): Promise<void> {
  const watched = [...pids]
  const survivors = (): number[] => watched.filter((pid) => !hasPidExited(pid))
  try {
    await expect.poll(survivors, { timeout: 15_000, message }).toEqual([])
  } catch (error) {
    if (!survivors().every(isStuckInKernel)) {
      throw error
    }
  }
}

/**
 * Ends this test's own app and daemon. 'reboot' is macOS's order: the daemon gets SIGTERM, then the app is
 * killed; the relaunch must then read another boot id (ORCA_E2E_BOOT_IDENTITY). 'crash' kills both with no
 * warning and relaunches on the same boot. Leftover agents die as at power-off.
 */
export async function stopLikeTheMachine(
  app: ElectronApplication,
  userDataDir: string,
  mode: 'reboot' | 'crash'
): Promise<void> {
  const daemonPids = readDaemonPidFiles(userDataDir).filter((pid) => !hasPidExited(pid))
  const appPid = app.process().pid
  if (!appPid || daemonPids.length === 0) {
    throw new Error('the test-owned app or daemon is not running')
  }
  const daemonTree = daemonPids.flatMap(processTree)
  const appTree = processTree(appPid)
  if (mode === 'reboot') {
    signalAll(daemonPids, 'SIGTERM')
    await waitUntilDead(daemonPids, 'the test-owned daemon ignored SIGTERM')
  }
  signalAll([...daemonTree, ...appTree], 'SIGKILL')
  await waitUntilDead([...daemonTree, ...appTree], 'a test-owned process survived SIGKILL')
  // The app can respawn its daemon after the SIGTERM; the machine ends that one too, found by this test's data dir.
  const respawnedDaemons = await readDaemonsOnceSettled(userDataDir)
  const respawned = respawnedDaemons.flatMap(processTree)
  if (mode === 'reboot') {
    // A SIGKILLed daemon leaves an unclean marker, which would pause automatic resume on this same real boot.
    signalAll(respawnedDaemons, 'SIGTERM')
    await waitUntilDead(respawnedDaemons, 'a respawned test-owned daemon ignored SIGTERM')
  }
  signalAll(respawned, 'SIGKILL')
  await waitUntilDead(respawned, 'a respawned test-owned daemon survived SIGKILL')
  // Playwright's close can hang on a process it did not end itself.
  await closeElectronAppForE2E(app).catch(() => {})
}
