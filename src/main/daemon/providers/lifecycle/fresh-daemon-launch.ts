import { openAgentResumeWindow } from '../../../runtime/agent-resume/agent-resume-window'
import type { DaemonProcessHandle } from '../../launch/daemon-spawner'

let launchNoted: Promise<void> | null = null

async function recordLaunch(
  handle: Pick<DaemonProcessHandle, 'adopted' | 'mode'> | null | undefined,
  detectSystemRestart: () => Promise<number | null>,
  now: () => number
): Promise<void> {
  const freshDaemon = !!handle && !handle.adopted && handle.mode === undefined
  // Detect even when the daemon was adopted, so the stored boot stays current for the next launch.
  const previousBootStartedAtMs = await detectSystemRestart().catch((error: unknown) => {
    console.warn('[reboot-resume] reading the boot identity failed', error)
    return null
  })
  if (freshDaemon && previousBootStartedAtMs !== null) {
    // Records older than the boot that ended belong to an earlier one.
    openAgentResumeWindow({
      reason: 'reboot',
      startedAtMs: previousBootStartedAtMs,
      endedAtMs: now()
    })
  }
}

/**
 * Records how this launch got its daemon; only the first launch counts, so a later replacement is not a reboot.
 * A reboot (the machine booted again and this launch started a fresh daemon) opens a resume window.
 * `detectSystemRestart` runs on that first launch only: when the previous boot began if the OS booted again since, else null.
 */
export function noteDaemonLaunch(
  handle: Pick<DaemonProcessHandle, 'adopted' | 'mode'> | null | undefined,
  detectSystemRestart: () => Promise<number | null>,
  now: () => number = Date.now
): Promise<void> {
  launchNoted ??= recordLaunch(handle, detectSystemRestart, now)
  return launchNoted
}
