import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readBootIdentity as readBootId } from '../../agent-hooks/installation/locking/managed-hook-owner-identity'
import { writeFileAtomically } from '../../filesystem/atomic-file-publication'
import { readBootIdentity as readBootTime } from '../admission/automatic-work-run-marker-store'
import {
  isSameBoot,
  parseBootIdentity,
  type BootIdentity
} from '../../../shared/terminal/pty/admission/automatic-work-run-marker'

const BOOT_IDENTITY_FILE_NAME = 'boot-identity.json'
const PRIVATE_FILE_MODE = 0o600

export type BootIdentityDeps = {
  readBootId: () => Promise<string | undefined>
  now: () => number
  /** When the current boot began; null where an uptime cannot tell (Windows Fast Startup). */
  readBootTimeMs: (now: number) => number | null
}

async function readBootIdWithE2eOverride(): Promise<string | undefined> {
  // A test cannot reboot the machine, so it names the boot id the launch reads.
  return (
    (import.meta.env.MODE === 'e2e' && process.env.ORCA_E2E_BOOT_IDENTITY) || (await readBootId())
  )
}

const REAL_DEPS: BootIdentityDeps = {
  readBootId: readBootIdWithE2eOverride,
  now: Date.now,
  readBootTimeMs: (now) => readBootTime(now).bootTimeMs
}

/**
 * Stores this launch's OS boot id when it differs from the stored one. Returns when the boot that just ended
 * began, or null when this is no reboot: a first launch, the same boot, Windows or an unreadable id. The id,
 * never a clock, decides.
 */
export async function recordBootIdentity(
  runtimeDir: string,
  deps: BootIdentityDeps = REAL_DEPS
): Promise<number | null> {
  const bootId = await deps.readBootId()
  const bootTimeMs = deps.readBootTimeMs(deps.now())
  if (!bootId || bootTimeMs === null) {
    return null
  }
  const path = join(runtimeDir, BOOT_IDENTITY_FILE_NAME)
  // A missing or unreadable record counts as a first launch.
  const previous = parseBootIdentity(await readFile(path, 'utf8').catch(() => ''))
  const current: BootIdentity = { bootId, bootTimeMs: Math.round(bootTimeMs) }
  if (previous && isSameBoot(previous, current)) {
    return null
  }
  try {
    writeFileAtomically(path, JSON.stringify(current), { mode: PRIVATE_FILE_MODE })
  } catch (error) {
    console.warn('[reboot-resume] storing the boot identity failed', error)
  }
  return previous?.bootTimeMs ?? null
}
