// @vitest-environment happy-dom

import { cleanup, render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AgentStateIcon } from './AgentStateIcon'

const stylesheet = readFileSync(
  resolve(import.meta.dirname, '../../assets/agent-state-icons.css'),
  'utf8'
)

const windowState = vi.hoisted(() => ({ visible: true }))

vi.mock('./use-agent-icon-motion-active', () => ({
  useAgentIconWindowVisible: () => windowState.visible,
  useAgentIconMotionActive: () => windowState.visible
}))
vi.mock('@/hooks/theme/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => false }))

type ObserverCallback = (entries: { target: Element; isIntersecting: boolean }[]) => void
let reportIntersection: ObserverCallback = () => {}

class FakeIntersectionObserver {
  constructor(callback: ObserverCallback) {
    reportIntersection = callback
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

let styleElement: HTMLStyleElement

beforeEach(() => {
  windowState.visible = true
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
  styleElement = document.createElement('style')
  styleElement.textContent = stylesheet
  document.head.append(styleElement)
})
afterEach(() => {
  cleanup()
  styleElement.remove()
  vi.unstubAllGlobals()
})

function renderHalo(): Element {
  const { container } = render(<AgentStateIcon state="question" label="Waiting" />)
  return container.querySelector('[data-agent-state-icon]')!
}

function setOnScreen(icon: Element, isIntersecting: boolean): void {
  act(() => reportIntersection([{ target: icon, isIntersecting }]))
}

it('marks the icon while it is scrolled off screen and clears the mark when it returns', () => {
  const icon = renderHalo()
  expect(icon.hasAttribute('data-animation-offscreen')).toBe(false)

  setOnScreen(icon, false)
  expect(icon.hasAttribute('data-animation-offscreen')).toBe(true)

  setOnScreen(icon, true)
  expect(icon.hasAttribute('data-animation-offscreen')).toBe(false)
})

it('pauses every looping part under that mark, and everything under a hidden window', () => {
  // happy-dom does not resolve the cascade, so assert the rule that consumes the mark.
  const pausedBy = (selector: string): boolean =>
    new RegExp(`${selector}[^{}]*\\{[^}]*animation-play-state:\\s*paused`).test(stylesheet)
  const offscreenIcon = String.raw`\.agent-state-icon\[data-animation-offscreen\] \.agent-state-icon`
  for (const loopingPart of ['__trace svg', '__flip', '__halo', '__orbit']) {
    expect(pausedBy(offscreenIcon + loopingPart)).toBe(true)
  }
  expect(pausedBy(String.raw`\.agent-state-icon:not\(\.agent-state-icon--moving\) \*`)).toBe(true)
})

it('does not mark the icon moving while the window is hidden, even on screen', () => {
  windowState.visible = false
  const icon = renderHalo()
  expect(icon.classList.contains('agent-state-icon--moving')).toBe(false)
})

it('marks the icon moving while the window is visible and the icon is on screen', () => {
  const icon = renderHalo()
  setOnScreen(icon, true)
  expect(icon.classList.contains('agent-state-icon--moving')).toBe(true)
})
