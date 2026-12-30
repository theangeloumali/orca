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
import { NO_PROJECT_SECTION_CATALOG } from '../../worktree/project-sections/project-section-catalog'
import { buildMobileWorkspacePlan } from '../../worktree/workspace-list/workspace-list-sections'
import { INITIAL_MOBILE_VIEW } from '../../worktree/workspace-list/workspace-view-settings'
import type {
  FilterState,
  Section,
  SectionRepo
} from '../../worktree/workspace-list/workspace-list-types'
import { HostQuickFilterChips } from './host-quick-filter-chips'
import { useHostListForkParts } from './use-host-list-fork-parts'
import { withMachineSections, type MachineSectionsState } from './use-machine-sections'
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
  const plan = buildMobileWorkspacePlan({
    t,
    worktrees: [worktreeRow({ worktreeId: 'w1', repoId: 'r1', displayName: 'alpha-work' })],
    sortMode: 'name',
    filters,
    search,
    groupMode: 'repo',
    pinnedIds: new Set(),
    projectCatalog: {
      ...NO_PROJECT_SECTION_CATALOG,
      repos: [listed, emptyMember],
      projectGroups: [group]
    }
  })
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
  const base: HostListSections = {
    sections,
    rawSections: sections,
    uniqueRepos: [],
    hiddenProjects: indexHiddenProjects([], LOCAL_EXECUTION_HOST_ID),
    repoById: new Map(),
    collapsedGroups: new Set<string>(),
    projectOrderBy: 'manual'
  }
  const state: MachineSectionsState = {
    view: INITIAL_MOBILE_VIEW,
    search: '',
    hostAppearanceById: new Map(),
    hostHealthById: new Map(),
    hostLabelById: new Map([['ssh:m1', 'M1']]),
    hostPlatform: null,
    repoHostIdByRepoId: new Map([
      ['r1', 'local'],
      ['r2', 'ssh:m1']
    ]),
    servedProjectSections: null,
    desktopRepos: [],
    hostProjectGroups: []
  }

  function run(
    groupByMachine: boolean,
    stateChanges: Partial<MachineSectionsState> = {},
    baseChanges: Partial<HostListSections> = {}
  ): HostListSections {
    const list = { ...base, ...baseChanges }
    let result: HostListSections | null = null
    function Harness() {
      result = withMachineSections(() => (groupByMachine ? list : base))({
        state: { ...state, ...stateChanges, view: { ...state.view, groupByMachine } },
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

  it('lists the matches on a folded computer while a search is open', () => {
    const folded = { collapsedGroups: new Set(['host:ssh:m1', 'repo:a']) }
    expect(run(true, {}, folded).sections.map((s) => s.key)).not.toContain('repo:b@ssh:m1')
    const searched = run(true, { search: 'wt' }, folded).sections
    expect(searched.find((s) => s.key === 'repo:b@ssh:m1')?.data).toHaveLength(1)
    expect(searched.find((s) => s.key === 'repo:a@local')?.data).toHaveLength(1)
    expect(searched.find((s) => s.key === 'host:ssh:m1')?.machine?.collapsed).toBe(false)
  })

  describe('with a project group on the other computer', () => {
    const remoteGroup = { ...group, connectionId: 'm1' }
    const groupHeader: Section = {
      key: GROUP_KEY,
      title: 'Group',
      isProjectGroup: true,
      data: []
    }
    const catalog = {
      desktopRepos: [listed, { ...emptyMember, connectionId: 'm1' }],
      hostProjectGroups: [remoteGroup]
    }
    const listOf = (rows: Section[]) => ({ sections: rows, rawSections: rows })

    it('heads the group under the computer that has it', () => {
      const [local, remote] = sections
      const keys = run(true, catalog, listOf([local!, groupHeader, remote!])).rawSections.map(
        (s) => s.key
      )
      expect(keys).toEqual([
        'host:local',
        'repo:a@local',
        'host:ssh:m1',
        `${GROUP_KEY}@ssh:m1`,
        'repo:b@ssh:m1'
      ])
    })

    it('counts the rows a search lists for the name of their group', () => {
      const [local, remote] = sections
      const list = listOf([local!, groupHeader, remote!, { ...remote!, key: 'pinned' }])
      const machines = run(true, { ...catalog, search: 'group' }, list).rawSections.flatMap(
        ({ machine }) => (machine ? [[machine.hostId, machine.count]] : [])
      )
      expect(machines).toEqual([
        ['local', 1],
        ['ssh:m1', 1]
      ])
    })

    it('keeps the computer headers when folding the group hides its only rows there', () => {
      const [local] = sections
      const keys = run(true, catalog, {
        ...listOf([local!, groupHeader]),
        collapsedGroups: new Set([GROUP_KEY])
      }).rawSections.map((s) => s.key)
      expect(keys).toEqual(['host:local', 'repo:a@local', 'host:ssh:m1', `${GROUP_KEY}@ssh:m1`])
    })
  })
})

describe('fork quick filters', () => {
  afterEach(() => vi.clearAllMocks())

  it('hands the list header the chips with the view filters and the machine count', () => {
    const rows = [
      worktreeRow({ worktreeId: 'a', repoId: 'r1' }),
      worktreeRow({ worktreeId: 'b', repoId: 'r2' })
    ]
    const captured: ReactElement<{ children: ReactElement[] }>[] = []
    function Harness() {
      const parts = useHostListForkParts({
        sections: [],
        displayWorktrees: rows,
        collapsedGroups: new Set(),
        pendingCollapseKeys: new Set(),
        settings: { setFilter: vi.fn(), setGroupsCollapsed: vi.fn(), toggleCollapsed: vi.fn() },
        state: {
          view: INITIAL_MOBILE_VIEW,
          servedProjectSections: null,
          desktopRepos: [],
          hostProjectGroups: [],
          worktreesLoaded: true,
          repoHostIdByRepoId: new Map([
            ['r1', 'local'],
            ['r2', 'ssh:m1']
          ])
        },
        client: null,
        connState: 'disconnected',
        onCatalogChanged: vi.fn()
      })
      captured.push(parts.quickFilters)
      return null
    }
    act(() => {
      create(createElement(Harness))
    })
    const quickFilters = captured[0]!
    expect(isValidElement(quickFilters) && quickFilters.type === Fragment).toBe(true)
    const [chips] = quickFilters.props.children
    expect(chips.type).toBe(HostQuickFilterChips)
    expect(chips.props).toMatchObject({ filters: NO_WORKSPACE_ROW_FILTERS, machineCount: 2 })
  })
})
