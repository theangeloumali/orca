import { describe, expect, it } from 'vitest'
import { shouldDeferProjectGroupCollapse } from './host-filtering'
import type { HostSectionOption } from './host-section-rows'

const LOCAL_HOST: HostSectionOption = {
  id: 'local',
  kind: 'local',
  label: 'This Mac',
  detail: '',
  health: 'local'
}
const REMOTE_HOST: HostSectionOption = {
  ...LOCAL_HOST,
  id: 'ssh:box',
  kind: 'ssh',
  label: 'box',
  health: 'available'
}
const TWO_HOSTS = [LOCAL_HOST, REMOTE_HOST]
const ONE_HOST = [LOCAL_HOST]
const view = { workspaceHostScope: 'all' as const, visibleWorkspaceHostIds: null }

describe('shouldDeferProjectGroupCollapse', () => {
  it('defers under Group by Host even when Machines sections are off', () => {
    expect(
      shouldDeferProjectGroupCollapse({ ...view, hostOptions: ONE_HOST, groupByHost: true })
    ).toBe(true)
  })

  it('defers with Machines sections on, off Group by Host, once sections can draw', () => {
    expect(
      shouldDeferProjectGroupCollapse({
        ...view,
        hostOptions: TWO_HOSTS,
        groupByHost: false,
        showHostSections: true
      })
    ).toBe(true)
  })

  it('does not defer while sections cannot draw or are off', () => {
    expect(
      shouldDeferProjectGroupCollapse({
        ...view,
        hostOptions: ONE_HOST,
        groupByHost: false,
        showHostSections: true
      })
    ).toBe(false)
    expect(
      shouldDeferProjectGroupCollapse({ ...view, hostOptions: TWO_HOSTS, groupByHost: false })
    ).toBe(false)
  })
})
