import { describe, expect, it } from 'vitest'
import type { HiddenProjects } from '../../project/catalog/hidden-projects'
import { shouldHideEmptyProjectGroups } from './project-group-sections'

const hiddenStale: HiddenProjects = {
  any: true,
  isRowHidden: () => false,
  isProjectHidden: (repoId) => repoId === 'stale'
}
const grouped = { groupBy: 'repo' as const, projectGroups: [{ id: 'work' }], filterRepoIds: [] }

describe('shouldHideEmptyProjectGroups', () => {
  it('hides empty groups under the Active filter', () => {
    expect(shouldHideEmptyProjectGroups({ ...grouped, hideEmptyProjectGroups: true })).toBe(true)
  })

  it('hides empty groups while a project filter lists something', () => {
    expect(shouldHideEmptyProjectGroups({ ...grouped, filterRepoIds: ['orca'] })).toBe(true)
  })

  it('keeps empty groups when the filter names only hidden projects', () => {
    const staleFilter = { ...grouped, filterRepoIds: ['stale'], hiddenProjects: hiddenStale }
    expect(shouldHideEmptyProjectGroups(staleFilter)).toBe(false)
  })

  it('keeps empty groups with no filter, or outside project grouping', () => {
    expect(shouldHideEmptyProjectGroups(grouped)).toBe(false)
    const byStatus = { ...grouped, groupBy: 'pr-status' as const, filterRepoIds: ['orca'] }
    expect(shouldHideEmptyProjectGroups(byStatus)).toBe(false)
  })
})
