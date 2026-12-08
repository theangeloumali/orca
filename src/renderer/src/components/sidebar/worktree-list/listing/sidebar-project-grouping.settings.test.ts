import { describe, expect, it } from 'vitest'
import type { ProjectGroupingSettings } from '../../../../../../shared/project/grouping/project-grouping-settings'
import { getSidebarProjectGrouping } from './sidebar-project-grouping'

const projection = { projects: [], setups: [] }
const repositoryMode: ProjectGroupingSettings = { mode: 'repository', overrides: {} }

describe('getSidebarProjectGrouping grouping settings', () => {
  it.each([false, true])('carries the settings with machine sections %s', (showMachineSections) => {
    expect(
      getSidebarProjectGrouping(projection, showMachineSections, repositoryMode).groupingSettings
    ).toBe(repositoryMode)
  })

  it('does not reuse the machine-section model across different settings', () => {
    const other: ProjectGroupingSettings = { mode: 'separate', overrides: {} }
    getSidebarProjectGrouping(projection, true, repositoryMode)

    expect(getSidebarProjectGrouping(projection, true, other).groupingSettings).toBe(other)
  })
})
