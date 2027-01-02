// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAgentIconMotionActive } from './use-agent-icon-motion-active'

describe('useAgentIconMotionActive', () => {
  const setDocumentVisibility = (visibilityState: DocumentVisibilityState): void => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: visibilityState
    })
    document.dispatchEvent(new Event('visibilitychange'))
  }
  afterEach(() => {
    cleanup()
    setDocumentVisibility('visible')
  })

  it('keeps moving while Orca is visible behind another focused app', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    const { result } = renderHook(() => useAgentIconMotionActive())
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(result.current).toBe(true)
  })

  it('stops while the window is hidden and resumes when it returns', () => {
    const { result } = renderHook(() => useAgentIconMotionActive())
    act(() => setDocumentVisibility('hidden'))
    expect(result.current).toBe(false)
    act(() => setDocumentVisibility('visible'))
    expect(result.current).toBe(true)
  })
})
