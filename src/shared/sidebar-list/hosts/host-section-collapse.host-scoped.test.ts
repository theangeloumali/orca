import { describe, expect, it } from 'vitest'
import { hasHostScopedCollapse } from './host-section-collapse'

const view = {
  groupBy: 'repo' as const,
  workspaceHostScope: 'all',
  visibleWorkspaceHostIds: null
}

describe('hasHostScopedCollapse', () => {
  it('is true for a multi-host filter with Machines sections off', () => {
    expect(hasHostScopedCollapse({ ...view, visibleWorkspaceHostIds: ['local', 'ssh:box'] })).toBe(
      true
    )
  })

  it('is true for a one-host scope, Group by Host and Machines sections', () => {
    expect(hasHostScopedCollapse({ ...view, workspaceHostScope: 'ssh:box' })).toBe(true)
    expect(hasHostScopedCollapse({ ...view, groupBy: 'host' })).toBe(true)
    expect(hasHostScopedCollapse({ ...view, showHostSections: true })).toBe(true)
  })

  it('is false with no host filter, no Group by Host and no Machines sections', () => {
    expect(hasHostScopedCollapse(view)).toBe(false)
  })
})
