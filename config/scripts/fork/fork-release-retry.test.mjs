import { expect, test } from 'vitest'
import { shouldRetryRelease } from './fork-release-retry.mjs'

const mac = (conclusion, steps) => ({ name: 'build (macos-15, pnpm install)', conclusion, steps })
const win = (conclusion, steps = [{}]) => ({
  name: 'build (windows-latest, pnpm install)',
  conclusion,
  steps
})
const failed = (extra = {}) => ({
  conclusion: 'failure',
  run_attempt: 1,
  run_number: 59,
  release_tags: [],
  ...extra
})

const report = (conclusion, steps = [{}, {}, {}]) => ({ name: 'report', conclusion, steps })

test('retries a macOS build cancelled before any step ran', () => {
  expect(shouldRetryRelease(failed(), [mac('cancelled', []), win('success')]).retry).toBe(true)
})

test('never retries a macOS build that ran and was cancelled mid-build', () => {
  expect(shouldRetryRelease(failed(), [mac('cancelled', [{}]), win('success')]).retry).toBe(false)
})

test('never retries when any job ran and failed', () => {
  expect(shouldRetryRelease(failed(), [mac('cancelled', []), win('failure')]).retry).toBe(false)
})

test('retries once: a rerun started by the workflow token starts no further run', () => {
  expect(shouldRetryRelease(failed({ run_attempt: 2 }), [mac('cancelled', [])]).retry).toBe(false)
})

test('leaves a run someone cancelled alone', () => {
  expect(
    shouldRetryRelease(failed({ conclusion: 'cancelled' }), [mac('cancelled', [])]).retry
  ).toBe(false)
})

test('never republishes an older build once a later run has released', () => {
  const run = failed({ release_tags: ['v1.4.287-angelo.60'] })
  expect(shouldRetryRelease(run, [mac('cancelled', [])]).retry).toBe(false)
})

test('retries when only an earlier run published, even if it published later (run 47093084941)', () => {
  const run = failed({ release_tags: ['v1.4.284-angelo.58', 'v1.4.281-angelo.49'] })
  expect(shouldRetryRelease(run, [mac('cancelled', [])]).retry).toBe(true)
})

test('an equal run number is the same run, not a newer release', () => {
  const run = failed({ release_tags: ['v1.4.287-angelo.59'] })
  expect(shouldRetryRelease(run, [mac('cancelled', [])]).retry).toBe(true)
})

test('ignores tags without an angelo run number', () => {
  const run = failed({ release_tags: ['v1.4.287', 'v1.4.290-angelo.x', 'nightly'] })
  expect(shouldRetryRelease(run, [mac('cancelled', [])]).retry).toBe(true)
})

test('retries when the only later tag was a draft the workflow filtered out', () => {
  const published = ['v1.4.284-angelo.58'] // a draft v1.4.287-angelo.60 is dropped by the jq select(.draft | not)
  expect(
    shouldRetryRelease(failed({ release_tags: published }), [mac('cancelled', [])]).retry
  ).toBe(true)
})

test('treats a missing release_tags as no newer release', () => {
  const run = failed()
  delete run.release_tags
  expect(shouldRetryRelease(run, [mac('cancelled', [])]).retry).toBe(true)
})

test('leaves a successful run alone', () => {
  expect(
    shouldRetryRelease(
      { conclusion: 'success', run_attempt: 1, run_number: 59, release_tags: [] },
      [mac('success', [{}])]
    ).retry
  ).toBe(false)
})

test('retries a runner-starved macOS build when the report job is red by design (run 46894946019)', () => {
  const jobs = [
    { name: 'merge', conclusion: 'success', steps: [{}] },
    mac('cancelled', []),
    win('success'),
    report('failure')
  ]
  expect(shouldRetryRelease(failed(), jobs).retry).toBe(true)
})

test('never retries when report is red and a build ran and failed', () => {
  expect(
    shouldRetryRelease(failed(), [mac('cancelled', []), win('failure'), report('failure')]).retry
  ).toBe(false)
})

test('does not ignore a job merely named like report', () => {
  expect(
    shouldRetryRelease(failed(), [mac('cancelled', []), { ...report('failure'), name: 'report-x' }])
      .retry
  ).toBe(false)
})

test('still retries when report succeeded or was skipped', () => {
  for (const conclusion of ['success', 'skipped']) {
    expect(shouldRetryRelease(failed(), [mac('cancelled', []), report(conclusion, [])]).retry).toBe(
      true
    )
  }
})

test('never retries when report is red and the macOS build ran before it was cancelled', () => {
  expect(shouldRetryRelease(failed(), [mac('cancelled', [{}]), report('failure')]).retry).toBe(
    false
  )
})
