import { createElement, Fragment, isValidElement, type ReactElement } from 'react'
import { act, create } from 'react-test-renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NO_WORKSPACE_ROW_FILTERS } from '../../../../src/shared/workspace-view/workspace-row-filters'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../src/shared/execution-host/execution-host'
import { indexHiddenProjects } from '../../../../src/shared/project/catalog/hidden-projects'
import type { ProjectGroup } from '../../../../src/shared/project/groups/project-group-types'
import { worktreeRow } from '../../test-support/worktree-row-fixture'
import {
  buildMobileWorkspacePlan,
  NO_PROJECT_SECTION_CATALOG
} from '../../worktree/workspace-list/workspace-list-sections'
import type {
  FilterState,
  Section,
  SectionRepo
} from '../../worktree/workspace-list/workspace-list-types'
import type { HostScreenState } from '../use-host-screen-state'
import { HostQuickFilterChips } from './host-quick-filter-chips'
import { useHostListForkParts } from './use-host-list-fork-parts'
import { withMachineSections } from './use-machine-sections'
import type { HostListSections } from './use-host-list-sections'

// The chips and headers pull in react-native, which node cannot load; the test reads their props only.
vi.mock('../organize/use-host-organize-hints', () => ({ useHostOrganizeHints: () => null }))
vi.mock('../organize/HostOrganizeHints', () => ({ HostOrganizeHints: () => null }))
vi.mock('./host-machine-section-header', () => ({ HostMachineSectionHeader: () => null }))
vi.mock('./host-quick-filter-chips', () => ({ HostQuickFilterChips: () => null }))

const t = (_key: string, fallback: string) => fallback
const group: ProjectGroup = {
  id: 'g1',
  name: 'Group',
  parentPath: null,
  parentGroupId: null,
  createdFrom: 'manual',
  tabOrder: 0,
  isCollapsed: false,
  color: null,
  createdAt: 0,
  updatedAt: 0
}
const GROUP_KEY = 'project-group:g1'
const listed: SectionRepo = { id: 'r1', displayName: 'Alpha', path: '/a' }
const emptyMember: SectionRepo = {
  id: 'r2',
  displayName: 'Beta',
  path: '/b',
  projectGroupId: 'g1'
}

function sectionKeys(filters: FilterState, search: string): string[] {
  const plan = buildMobileWorkspacePlan(
    t,
    [worktreeRow({ worktreeId: 'w1', repoId: 'r1', displayName: 'alpha-work' })],
    'name',
    filters,
    search,
    'repo',
    new Set(),
    { ...NO_PROJECT_SECTION_CATALOG, repos: [listed, emptyMember], projectGroups: [group] }
  )
  return plan.render(new Set()).map((section) => section.key)
}

describe('project group tree narrowing', () => {
  it('lists a group with no rows while the list is not narrowed', () => {
    expect(sectionKeys(NO_WORKSPACE_ROW_FILTERS, '')).toContain(GROUP_KEY)
  })

  it('hides that group once a search narrows the list', () => {
    expect(sectionKeys(NO_WORKSPACE_ROW_FILTERS, 'alpha')).not.toContain(GROUP_KEY)
  })

  it('hides that group once the project filter narrows the list', () => {
    const filters = { ...NO_WORKSPACE_ROW_FILTERS, filterRepoIds: ['r1'] }
    expect(sectionKeys(filters, '')).not.toContain(GROUP_KEY)
  })
})

function machineSection(key: string, hostId: ExecutionHostId, repoId: string): Section {
  return {
    key,
    title: key,
    data: [{ row: worktreeRow({ worktreeId: key, repoId, hostId }), view: {} }]
  }
}

describe('machine sections', () => {
  const sections = [
    machineSection('repo:a', 'local', 'r1'),
    machineSection('repo:b', 'ssh:m1', 'r2')
  ]
  const base = {
    sections,
    rawSections: sections,
    uniqueRepos: [],
    hiddenProjects: indexHiddenProjects([], LOCAL_EXECUTION_HOST_ID),
    repoById: new Map(),
    collapsedGroups: new Set<string>(),
    projectOrderBy: 'manual'
  } as unknown as HostListSections
  const state = {
    view: { ...NO_WORKSPACE_ROW_FILTERS, groupByMachine: true, filters: NO_WORKSPACE_ROW_FILTERS },
    search: '',
    hostAppearanceById: new Map(),
    hostHealthById: new Map(),
    hostLabelById: new Map([['ssh:m1', 'M1']]),
    hostPlatform: null,
    repoHostIdByRepoId: new Map([
      ['r1', 'local'],
      ['r2', 'ssh:m1']
    ])
  } as unknown as HostScreenState

  function run(groupByMachine: boolean): HostListSections {
    let result: HostListSections | null = null
    function Harness() {
      result = withMachineSections(() => base)({
        state: { ...state, view: { ...state.view, groupByMachine } } as HostScreenState,
        displayWorktrees: sections.flatMap((s) => s.data.map((d) => d.row))
      })
      return null
    }
    act(() => {
      create(createElement(Harness))
    })
    if (!result) {
      throw new Error('hook did not render')
    }
    return result
  }

  it('builds one header per host, local first, over its own sections', () => {
    const keys = run(true).rawSections.map((s) => s.key)
    expect(keys.filter((key) => key.startsWith('host:'))).toEqual(['host:local', 'host:ssh:m1'])
  })

  it('leaves the plain list when Machines is off', () => {
    expect(run(false)).toBe(base)
  })
})

describe('fork quick filters', () => {
  afterEach(() => vi.clearAllMocks())

  it('hands the list header the chips with the view filters and the machine count', () => {
    const rows = [
      worktreeRow({ worktreeId: 'a', repoId: 'r1' }),
      worktreeRow({ worktreeId: 'b', repoId: 'r2' })
    ]
    const captured: ReactElement[] = []
    function Harness() {
      const parts = useHostListForkParts({
        sections: [],
        displayWorktrees: rows,
        collapsedGroups: new Set(),
        pendingCollapseKeys: new Set(),
        settings: { setFilter: vi.fn() },
        state: {
          view: { filters: NO_WORKSPACE_ROW_FILTERS },
          repoHostIdByRepoId: new Map([
            ['r1', 'local'],
            ['r2', 'ssh:m1']
          ])
        },
        client: null,
        connState: 'disconnected',
        onCatalogChanged: vi.fn()
      } as never)
      captured.push(parts.quickFilters as ReactElement<{ children: ReactElement[] }>)
      return null
    }
    act(() => {
      create(createElement(Harness))
    })
    const quickFilters = captured[0] as ReactElement<{ children: ReactElement[] }>
    expect(isValidElement(quickFilters) && quickFilters.type === Fragment).toBe(true)
    const [chips] = quickFilters.props.children
    expect(chips.type).toBe(HostQuickFilterChips)
    expect(chips.props).toMatchObject({ filters: NO_WORKSPACE_ROW_FILTERS, machineCount: 2 })
  })
})
