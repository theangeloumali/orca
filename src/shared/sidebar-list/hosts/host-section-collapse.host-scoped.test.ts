import { describe, expect, it } from 'vitest'
import { hasHostScopedCollapse } from './host-section-collapse'

const view = {
  workspaceHostScope: 'all',
  visibleWorkspaceHostIds: null
}

describe('hasHostScopedCollapse', () => {
  it('is true for a multi-host filter with Machines sections off', () => {
    expect(hasHostScopedCollapse({ ...view, visibleWorkspaceHostIds: ['local', 'ssh:box'] })).toBe(
      true
    )
  })

  it('is true for a one-host scope and Machines sections', () => {
    expect(hasHostScopedCollapse({ ...view, workspaceHostScope: 'ssh:box' })).toBe(true)
    expect(hasHostScopedCollapse({ ...view, showHostSections: true })).toBe(true)
  })

  it('is false with no host filter and no Machines sections', () => {
    expect(hasHostScopedCollapse(view)).toBe(false)
  })
})
