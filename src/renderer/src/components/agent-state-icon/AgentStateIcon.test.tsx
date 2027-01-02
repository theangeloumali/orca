// @vitest-environment happy-dom

import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import StatusIndicator from '@/components/sidebar/workspace-card/surface/StatusIndicator'
import type { WorktreeStatus } from '#shared/worktree/row-display/worktree-status-rollup'
import { AgentStateIcon } from './AgentStateIcon'
import {
  agentIconStateForListStatus,
  agentIconStateForWorktreeStatus,
  type AgentIconState
} from './agent-icon-states'

const motion = vi.hoisted(() => ({ windowVisible: true, reduced: false }))

vi.mock('./use-agent-icon-motion-active', () => ({
  useAgentIconWindowVisible: () => motion.windowVisible,
  useAgentIconMotionActive: () => motion.windowVisible && !motion.reduced
}))
vi.mock('@/hooks/theme/usePrefersReducedMotion', () => ({
  usePrefersReducedMotion: () => motion.reduced
}))

beforeEach(() => {
  motion.windowVisible = true
  motion.reduced = false
})
afterEach(cleanup)

const WORKTREE_EXPECTED: Record<WorktreeStatus, AgentIconState> = {
  working: 'working',
  monitoring: 'watching',
  permission: 'permission',
  failed: 'failed',
  interrupted: 'paused',
  unconfirmed: 'question',
  done: 'review',
  active: 'idle',
  inactive: 'idle'
}

it.each(Object.entries(WORKTREE_EXPECTED))(
  'maps worktree status %s to the %s icon',
  (status, state) => {
    expect(agentIconStateForWorktreeStatus(status)).toBe(state)
  }
)

it.each([
  ['working', undefined, undefined, 'working'],
  ['monitoring', undefined, undefined, 'watching'],
  ['blocked', undefined, undefined, 'permission'],
  ['waiting', undefined, undefined, 'question'],
  ['waiting', undefined, 'AskUserQuestion', 'question'],
  ['waiting', undefined, 'request_user_input', 'question'],
  ['waiting', undefined, 'Bash', 'permission'],
  ['permission', undefined, undefined, 'permission'],
  ['unconfirmed', undefined, undefined, 'question'],
  ['interrupted', undefined, undefined, 'paused'],
  ['failed', undefined, undefined, 'failed'],
  ['done', true, undefined, 'review'],
  ['done', undefined, undefined, 'review'],
  ['done', false, undefined, 'idle'],
  ['idle', undefined, undefined, 'idle'],
  ['unverifiable', undefined, undefined, 'idle']
] as const)(
  'maps list status %s (unread %s, tool %s) to the %s icon',
  (status, unread, toolName, state) => {
    expect(agentIconStateForListStatus(status, { unread, toolName })).toBe(state)
  }
)

it.each([
  ['done', true, 'review'],
  ['done', undefined, 'review'],
  ['done', false, 'idle'],
  ['working', false, 'working']
] as const)('maps worktree status %s (unread %s) to the %s icon', (status, unread, state) => {
  expect(agentIconStateForWorktreeStatus(status, unread)).toBe(state)
})

it('falls back to Idle for a status it does not know', () => {
  expect(agentIconStateForWorktreeStatus('not-a-status')).toBe('idle')
  expect(agentIconStateForListStatus('not-a-status')).toBe('idle')
  expect(agentIconStateForListStatus('toString')).toBe('idle')
})

it('puts the moving class on the icon only while the motion hook says active', () => {
  const { container, rerender } = render(<AgentStateIcon state="working" label="Working" />)
  expect(container.querySelector('.agent-state-icon--moving')).not.toBeNull()
  motion.windowVisible = false
  rerender(<AgentStateIcon state="working" label="Working again" />)
  expect(container.querySelector('.agent-state-icon--moving')).toBeNull()
  expect(container.querySelector('[data-agent-icon-trace]')).not.toBeNull()
})

it('draws no motion under reduced motion and shows the canonical glyph', () => {
  motion.reduced = true
  const { container } = render(<AgentStateIcon state="working" label="Working" />)
  expect(container.querySelector('.agent-state-icon--moving')).toBeNull()
  expect(container.querySelector('[data-agent-icon-trace]')).toBeNull()
  expect(container.querySelector('[data-agent-icon-glyph]')).not.toBeNull()
})

it('circles the watching mark while it moves and keeps the dot when it is still', () => {
  const moving = render(<AgentStateIcon state="watching" label="Monitoring" />)
  expect(moving.container.querySelector('.agent-state-icon__orbit')).not.toBeNull()
  cleanup()
  const still = render(<AgentStateIcon state="watching" label="Monitoring" still />)
  expect(still.container.querySelector('.agent-state-icon__orbit')).toBeNull()
  expect(still.container.querySelectorAll('path')).toHaveLength(2)
})

it('draws no halo on a still icon but keeps the disc and glyph', () => {
  const { container } = render(<AgentStateIcon state="permission" label="Needs approval" still />)
  expect(container.querySelector('[data-agent-icon-halo]')).toBeNull()
  expect(container.querySelector('circle')).not.toBeNull()
  expect(container.querySelector('path')).not.toBeNull()
})

it('names the icon by its state, and hides it when the label is null', () => {
  const named = render(<AgentStateIcon state="failed" label="Failed" />)
  expect(named.getByRole('img', { name: 'Failed' })).not.toBeNull()
  cleanup()
  const decorative = render(<AgentStateIcon state="failed" label={null} />)
  expect(decorative.container.querySelector('[role="img"]')).toBeNull()
  expect(decorative.container.firstElementChild?.getAttribute('aria-hidden')).toBe('true')
})

it('keeps StatusIndicator props, glyph ink marker and accessible name', () => {
  const { container, getByRole } = render(
    <TooltipProvider>
      <StatusIndicator status="permission" className="mt-0.5" data-testid="slot" />
    </TooltipProvider>
  )
  const slot = container.querySelector('[data-testid="slot"]')
  expect(slot?.className).toContain('mt-0.5')
  expect(slot?.hasAttribute('data-status-glyph-ink')).toBe(true)
  expect(getByRole('img', { name: 'Needs permission' })).not.toBeNull()
})

it('hides the StatusIndicator icon from assistive tech when the caller marks it hidden', () => {
  const { container, queryByRole } = render(
    <TooltipProvider>
      <StatusIndicator status="working" aria-hidden="true" showTooltip={false} />
    </TooltipProvider>
  )
  expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true')
  expect(queryByRole('img')).toBeNull()
})
