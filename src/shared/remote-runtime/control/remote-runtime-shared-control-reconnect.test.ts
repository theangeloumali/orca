import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SharedControlReconnectScheduler } from './remote-runtime-shared-control-reconnect'

const FAST_DELAYS_MS = [250, 500, 1000, 2000, 4000, 8000, 15_000, 30_000]
const SLOW_DELAYS_MS = [60_000, 120_000, 300_000, 300_000, 300_000]

function failAttempt(scheduler: SharedControlReconnectScheduler, expectedDelayMs: number): void {
  const open = vi.fn()
  scheduler.scheduleWithDefaultBackoff(false, open)
  vi.advanceTimersByTime(expectedDelayMs - 1)
  expect(open).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(open).toHaveBeenCalledTimes(1)
}

function failThroughFastDelays(scheduler: SharedControlReconnectScheduler): void {
  for (const delayMs of FAST_DELAYS_MS) {
    failAttempt(scheduler, delayMs)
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

  it('keeps 250 ms to 30 s for the first eight attempts, then backs off to 5 min', () => {
    const scheduler = new SharedControlReconnectScheduler()
    failThroughFastDelays(scheduler)
    for (const delayMs of SLOW_DELAYS_MS) {
      failAttempt(scheduler, delayMs)
    }
  })

  it.each([
    { label: 'with subscribers', subscriptionCount: 2 },
    { label: 'without subscribers', subscriptionCount: 0 }
  ])('backs off the full sequence after a socket close $label', ({ subscriptionCount }) => {
    const scheduler = new SharedControlReconnectScheduler()
    for (const delayMs of [...FAST_DELAYS_MS, ...SLOW_DELAYS_MS]) {
      const open = vi.fn()
      scheduler.scheduleAfterSocketClose({
        intentionallyClosed: false,
        manuallyDisconnected: false,
        capabilityPaused: false,
        subscriptionCount,
        open
      })
      vi.advanceTimersByTime(delayMs - 1)
      expect(open).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(open).toHaveBeenCalledTimes(1)
    }
  })

  it('schedules nothing for a capability-paused connection with no subscribers', () => {
    const scheduler = new SharedControlReconnectScheduler()
    scheduler.scheduleAfterSocketClose({
      intentionallyClosed: false,
      manuallyDisconnected: false,
      capabilityPaused: true,
      subscriptionCount: 0,
      open: vi.fn()
    })
    expect(scheduler.isScheduled).toBe(false)
  })

  it('returns to 250 ms after retryNow clears a pending long wait', () => {
    const scheduler = new SharedControlReconnectScheduler()
    failThroughFastDelays(scheduler)
    failAttempt(scheduler, 60_000)
    const pendingOpen = vi.fn()
    scheduler.scheduleWithDefaultBackoff(false, pendingOpen)
    expect(scheduler.retryNow()).toBe(true)
    expect(pendingOpen).toHaveBeenCalledTimes(1)
    failAttempt(scheduler, 250)
  })

  it('returns to 250 ms after retryNow even when no wait is pending', () => {
    const scheduler = new SharedControlReconnectScheduler()
    failThroughFastDelays(scheduler)
    expect(scheduler.retryNow()).toBe(false)
    failAttempt(scheduler, 250)
  })

  it('returns to 250 ms after resetAttempt, which a stable open triggers', () => {
    const scheduler = new SharedControlReconnectScheduler()
    failThroughFastDelays(scheduler)
    failAttempt(scheduler, 60_000)
    scheduler.resetAttempt()
    failAttempt(scheduler, 250)
  })

  it('schedules nothing when intentionally closed', () => {
    const scheduler = new SharedControlReconnectScheduler()
    failThroughFastDelays(scheduler)
    const open = vi.fn()
    scheduler.scheduleWithDefaultBackoff(true, open)
    vi.advanceTimersByTime(600_000)
    expect(open).not.toHaveBeenCalled()
    expect(scheduler.isScheduled).toBe(false)
    expect(scheduler.attemptCount).toBe(FAST_DELAYS_MS.length)
  })

  it('treats a schedule call as a no-op while a timer is pending', () => {
    const scheduler = new SharedControlReconnectScheduler()
    failThroughFastDelays(scheduler)
    const first = vi.fn()
    const second = vi.fn()
    scheduler.scheduleWithDefaultBackoff(false, first)
    scheduler.scheduleWithDefaultBackoff(false, second)
    expect(scheduler.attemptCount).toBe(FAST_DELAYS_MS.length + 1)
    vi.advanceTimersByTime(60_000)
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).not.toHaveBeenCalled()
  })
})
