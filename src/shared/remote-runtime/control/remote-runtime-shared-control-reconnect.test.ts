import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SharedControlReconnectScheduler } from './remote-runtime-shared-control-reconnect'

const FAST_ATTEMPT_DELAYS_MS = [250, 500, 1000, 2000, 4000]
const SLOW_TAIL_DELAYS_MS = [8000, 15_000, 30_000, 60_000, 120_000, 300_000, 300_000]

function failOneAttempt(scheduler: SharedControlReconnectScheduler, expectedDelayMs: number): void {
  const open = vi.fn()
  scheduler.scheduleWithDefaultBackoff(false, open)
  vi.advanceTimersByTime(expectedDelayMs - 1)
  expect(open).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(open).toHaveBeenCalledTimes(1)
}

function exhaustFastAttempts(scheduler: SharedControlReconnectScheduler): void {
  for (const delayMs of FAST_ATTEMPT_DELAYS_MS) {
    failOneAttempt(scheduler, delayMs)
  }
}

describe('SharedControlReconnectScheduler backoff', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // Zero jitter keeps the asserted delays exact.
    vi.spyOn(Math, 'random').mockReturnValue(0)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('keeps the fast table for the first five attempts', () => {
    const scheduler = new SharedControlReconnectScheduler()
    exhaustFastAttempts(scheduler)
    expect(scheduler.attemptCount).toBe(5)
  })

  it('switches to the idle table after five failures even with subscribers', () => {
    const scheduler = new SharedControlReconnectScheduler()
    exhaustFastAttempts(scheduler)
    for (const delayMs of SLOW_TAIL_DELAYS_MS) {
      const open = vi.fn()
      scheduler.scheduleAfterSocketClose({
        intentionallyClosed: false,
        manuallyDisconnected: false,
        capabilityPaused: false,
        subscriptionCount: 2,
        open
      })
      vi.advanceTimersByTime(delayMs - 1)
      expect(open).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(open).toHaveBeenCalledTimes(1)
    }
  })

  it('returns to the fast table after a stable open resets the attempt counter', () => {
    const scheduler = new SharedControlReconnectScheduler()
    exhaustFastAttempts(scheduler)
    failOneAttempt(scheduler, 8000)
    scheduler.resetAttempt()
    failOneAttempt(scheduler, 250)
  })

  it('returns to the fast table after a user-initiated retryNow', () => {
    const scheduler = new SharedControlReconnectScheduler()
    exhaustFastAttempts(scheduler)
    scheduler.scheduleWithDefaultBackoff(false, vi.fn())
    expect(scheduler.retryNow()).toBe(true)
    failOneAttempt(scheduler, 250)
  })

  it('keeps the idle table for a caller that already passes it', () => {
    const scheduler = new SharedControlReconnectScheduler()
    const open = vi.fn()
    scheduler.scheduleWithIdleBackoff(false, open)
    vi.advanceTimersByTime(250)
    expect(open).toHaveBeenCalledTimes(1)
    for (let attempt = 1; attempt < 8; attempt += 1) {
      scheduler.scheduleWithIdleBackoff(false, vi.fn())
      vi.runOnlyPendingTimers()
    }
    scheduler.scheduleWithIdleBackoff(false, open)
    vi.advanceTimersByTime(60_000)
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('schedules nothing when intentionally closed', () => {
    const scheduler = new SharedControlReconnectScheduler()
    exhaustFastAttempts(scheduler)
    const open = vi.fn()
    scheduler.scheduleWithDefaultBackoff(true, open)
    vi.advanceTimersByTime(600_000)
    expect(open).not.toHaveBeenCalled()
    expect(scheduler.isScheduled).toBe(false)
    expect(scheduler.attemptCount).toBe(5)
  })

  it('treats a schedule call as a no-op while a timer is pending', () => {
    const scheduler = new SharedControlReconnectScheduler()
    exhaustFastAttempts(scheduler)
    const first = vi.fn()
    const second = vi.fn()
    scheduler.scheduleWithDefaultBackoff(false, first)
    scheduler.scheduleWithDefaultBackoff(false, second)
    expect(scheduler.attemptCount).toBe(6)
    vi.advanceTimersByTime(8000)
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).not.toHaveBeenCalled()
  })
})
