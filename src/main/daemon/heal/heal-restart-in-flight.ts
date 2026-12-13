let healRestartsRunning = 0

/** Runs a heal's service restart; exits it causes read as panes respawning in place. */
export async function runHealRestart<T>(restart: () => Promise<T>): Promise<T> {
  healRestartsRunning += 1
  try {
    return await restart()
  } finally {
    healRestartsRunning -= 1
  }
}

/** A heal resumes every agent in place, as after a service crash, so a worker's Dispatch is held. */
export function restartExitRespawnsPane(replacedByRestart: boolean | undefined): boolean {
  return replacedByRestart === true && healRestartsRunning > 0
}
