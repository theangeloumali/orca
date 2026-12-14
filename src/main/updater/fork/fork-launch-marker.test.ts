import { describe, expect, it, vi } from 'vitest'
import { markForkLaunchedOnWindowLoad } from './fork-launch-marker'

function fakeWebContents(): {
  once: (event: 'did-finish-load', listener: () => void) => void
  finishLoad: () => void
} {
  const listeners: (() => void)[] = []
  return {
    once: (_event, listener) => {
      listeners.push(listener)
    },
    finishLoad: () => listeners.splice(0).forEach((listener) => listener())
  }
}

// The swap rolls back a build that never confirms; confirming at app-ready hid crashes before the window.
describe('markForkLaunchedOnWindowLoad', () => {
  it('confirms a swapped-in fork build only once its main window has loaded', () => {
    const contents = fakeWebContents()
    const markLaunched = vi.fn()
    markForkLaunchedOnWindowLoad(contents, true, markLaunched)
    expect(markLaunched).not.toHaveBeenCalled()
    contents.finishLoad()
    expect(markLaunched).toHaveBeenCalledTimes(1)
  })

  it('confirms nothing on an official build', () => {
    const contents = fakeWebContents()
    const markLaunched = vi.fn()
    markForkLaunchedOnWindowLoad(contents, false, markLaunched)
    contents.finishLoad()
    expect(markLaunched).not.toHaveBeenCalled()
  })
})
