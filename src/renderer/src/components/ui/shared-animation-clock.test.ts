// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { anchorToDocumentClock } from './shared-animation-clock'

const NAME = 'agent-icon-spin'

function renderIcons(count: number): HTMLElement[] {
  render(
    createElement(
      'div',
      null,
      Array.from({ length: count }, (_, index) =>
        createElement('span', {
          key: index,
          'data-testid': 'icon',
          onAnimationStart: (event) => anchorToDocumentClock(event, NAME)
        })
      )
    )
  )
  return screen.getAllByTestId('icon')
}

// The fork's state icons anchor every keyframe name they run, so this must stay exported.
describe('anchorToDocumentClock', () => {
  afterEach(cleanup)

  it('pins a matching animation to the shared clock', () => {
    const [icon] = renderIcons(1)
    const animation = { animationName: NAME, startTime: 5 }
    Object.defineProperty(icon, 'getAnimations', { value: () => [animation] })
    fireEvent.animationStart(icon!, { animationName: NAME })
    expect(animation.startTime).toBe(0)
  })

  it('batches document.getAnimations into one pass per frame', async () => {
    const icons = renderIcons(2)
    const running = (startTime: number) => ({
      animationName: NAME,
      playState: 'running',
      startTime
    })
    const animations = [running(5), running(7)]
    const getAnimations = vi.fn(() => animations)
    Object.defineProperty(document, 'getAnimations', { value: getAnimations, configurable: true })
    for (const icon of icons) {
      fireEvent.animationStart(icon, { animationName: NAME })
    }
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    await Promise.resolve()
    expect(getAnimations).toHaveBeenCalledTimes(1)
    expect(animations.map((a) => a.startTime)).toEqual([0, 0])
    Reflect.deleteProperty(document, 'getAnimations')
  })

  it('ignores another animation name', () => {
    const [icon] = renderIcons(1)
    const animation = { animationName: 'other', startTime: 5 }
    Object.defineProperty(icon, 'getAnimations', { value: () => [animation] })
    fireEvent.animationStart(icon!, { animationName: 'other' })
    expect(animation.startTime).toBe(5)
  })
})
