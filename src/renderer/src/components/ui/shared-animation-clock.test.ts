// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import type React from 'react'
import { anchorToDocumentClock } from './shared-animation-clock'

// The fork's state icons anchor every keyframe name they run, so this must stay exported.
describe('anchorToDocumentClock', () => {
  it('pins a matching animation to the shared clock', () => {
    const el = document.createElement('span')
    const animation = { animationName: 'agent-icon-spin', startTime: 5 }
    Object.defineProperty(el, 'getAnimations', { value: () => [animation] })
    anchorToDocumentClock(
      {
        animationName: 'agent-icon-spin',
        target: el
      } as unknown as React.AnimationEvent<HTMLElement>,
      'agent-icon-spin'
    )
    expect(animation.startTime).toBe(0)
  })

  it('batches document.getAnimations into one pass per frame', async () => {
    const first = document.createElement('span')
    const second = document.createElement('span')
    document.body.append(first, second)
    const running = (startTime: number) => ({
      animationName: 'agent-icon-spin',
      playState: 'running',
      startTime
    })
    const animations = [running(5), running(7)]
    const getAnimations = vi.fn(() => animations)
    Object.defineProperty(document, 'getAnimations', { value: getAnimations, configurable: true })
    for (const el of [first, second]) {
      anchorToDocumentClock(
        {
          animationName: 'agent-icon-spin',
          target: el
        } as unknown as React.AnimationEvent<HTMLElement>,
        'agent-icon-spin'
      )
    }
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    await Promise.resolve()
    expect(getAnimations).toHaveBeenCalledTimes(1)
    expect(animations.map((a) => a.startTime)).toEqual([0, 0])
    Reflect.deleteProperty(document, 'getAnimations')
  })

  it('ignores another animation name', () => {
    const el = document.createElement('span')
    const animation = { animationName: 'other', startTime: 5 }
    Object.defineProperty(el, 'getAnimations', { value: () => [animation] })
    anchorToDocumentClock(
      { animationName: 'other', target: el } as unknown as React.AnimationEvent<HTMLElement>,
      'agent-icon-spin'
    )
    expect(animation.startTime).toBe(5)
  })
})
