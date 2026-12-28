import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as ForkUpdateChecks from './fork-update-checks'

const HOUR = 60 * 60 * 1000

describe('startForkUpdateChecks', () => {
  // The checks start once per process, so each test loads a fresh module.
  let startForkUpdateChecks: typeof ForkUpdateChecks.startForkUpdateChecks
  beforeEach(async () => {
    vi.useFakeTimers()
    vi.resetModules()
    ;({ startForkUpdateChecks } = await import('./fork-update-checks'))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('checks shortly after launch, then every release cadence', async () => {
    const updater = { check: vi.fn(async () => {}) }
    startForkUpdateChecks(updater, () => true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(updater.check).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(4 * HOUR)
    expect(updater.check).toHaveBeenCalledTimes(2)
  })

  it('skips background checks while updates are Off, and resumes once they are back on', async () => {
    let enabled = false
    const updater = { check: vi.fn(async () => {}) }
    startForkUpdateChecks(updater, () => enabled)
    await vi.advanceTimersByTimeAsync(60_000 + 4 * HOUR)
    expect(updater.check).not.toHaveBeenCalled()
    enabled = true
    await vi.advanceTimersByTimeAsync(4 * HOUR)
    expect(updater.check).toHaveBeenCalledTimes(1)
  })
})
