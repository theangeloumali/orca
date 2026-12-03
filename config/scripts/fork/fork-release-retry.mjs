// Fork-only: decides whether a failed "Fork sync and release" run should be rerun once.
import { pathToFileURL } from 'node:url'

// A rerun started with the workflow token emits no event, so only the first attempt can retry.
export const MAX_ATTEMPTS = 2

// The report job exits 1 only on an upstream merge conflict, which still ships a build, so its red says nothing about the build.
const REPORT_JOB = 'report'

const stepCount = (job) => (job.steps ?? []).length

// The tag is v<version>-angelo.<GITHUB_RUN_NUMBER>, so run order, not publish time, says which build is newer.
const hasLaterRelease = (runNumber, tags = []) =>
  tags.some((tag) => Number(/-angelo\.(\d+)$/.exec(tag)?.[1] ?? 0) > runNumber)

/**
 * Retries only a failed run whose macOS build was cancelled before any step (no runner).
 * release_tags: published tag names; one from a later run_number means a rerun would make an older build "latest".
 * @param {{ conclusion: string, run_attempt: number, run_number: number, release_tags?: string[] }} run
 * @param {Array<{ name: string, conclusion: string | null, steps?: unknown[] }>} jobs
 */
export function shouldRetryRelease(run, jobs) {
  if (run.conclusion !== 'failure') {
    return { retry: false, reason: 'run did not fail' }
  }
  if (run.run_attempt >= MAX_ATTEMPTS) {
    return { retry: false, reason: 'already retried' }
  }
  if (hasLaterRelease(run.run_number, run.release_tags)) {
    return { retry: false, reason: 'a newer release is already published' }
  }
  if (
    jobs.some(
      (job) => job.name !== REPORT_JOB && job.conclusion === 'failure' && stepCount(job) > 0
    )
  ) {
    return { retry: false, reason: 'a job ran and failed' }
  }
  const macNoRunner = jobs.some(
    (job) =>
      job.name.startsWith('build (macos') && job.conclusion === 'cancelled' && stepCount(job) === 0
  )
  return macNoRunner
    ? { retry: true, reason: 'macOS build never got a runner' }
    : { retry: false, reason: 'no runner-less macOS cancellation' }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const input = JSON.parse(await new Response(process.stdin).text())
  console.log(JSON.stringify(shouldRetryRelease(input.run, input.jobs)))
}
