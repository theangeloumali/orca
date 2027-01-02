import { describe, expect, it } from 'vitest'
import type { WorktreeStatus } from '#shared/worktree/row-display/worktree-status-rollup'
import { agentLinesShowStatus } from './agent-lines-show-status'
import type { SlotLineSignal } from './worktree-card-slot-signal'

const signal = (kind: SlotLineSignal['kind'], monitoring = false): SlotLineSignal => ({
  kind,
  monitoring,
  at: null
})

describe('agentLinesShowStatus', () => {
  it.each<[WorktreeStatus, SlotLineSignal]>([
    ['working', signal('working')],
    ['monitoring', signal('working', true)],
    ['monitoring', signal('working')],
    ['permission', signal('needs')],
    ['failed', signal('failed')],
    ['done', signal('unread')],
    ['done', signal('seen')]
  ])('finds %s on a line that shows it', (status, line) => {
    expect(agentLinesShowStatus(status, [signal('idle'), line])).toBe(true)
  })

  it.each<[WorktreeStatus, SlotLineSignal]>([
    ['working', signal('working', true)],
    ['permission', signal('working')],
    ['failed', signal('seen')],
    ['active', signal('idle')]
  ])('keeps %s for the workspace when no line shows it', (status, line) => {
    expect(agentLinesShowStatus(status, [line])).toBe(false)
  })

  it('keeps every status for the workspace when it has no agent lines', () => {
    expect(agentLinesShowStatus('working', [])).toBe(false)
  })
})
