import { describe, expect, it, vi } from 'vitest'
import type { ProjectGroup } from '../../../../../../shared/project/groups/project-group-types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { Row } from '../../../../../../shared/sidebar-list/row-types'
import { buildRows } from '../grouping/build-rows.test-fixture'
import { addHostSectionRows } from '../../../../../../shared/sidebar-list/hosts/host-section-rows'
import { getWorkspaceStatusGroupKey } from '../../../../../../shared/workspace/status/workspace-statuses'
import { getCollapsibleSectionHeaderKeys, toggleSectionHeaderCollapse } from './header-event-guards'
import type { RenderRow } from '../listing/render-row'

const repo = (id: string, projectGroupId?: string): Repo => ({
  id,
  path: `/repos/${id}`,
  displayName: id,
  badgeColor: '#6366f1',
  addedAt: 0,
  projectGroupId
})

const group = (id: string, parentGroupId: string | null): ProjectGroup => ({
  id,
  name: id,
  parentPath: null,
  parentGroupId,
  createdFrom: 'manual',
  tabOrder: 0,
  isCollapsed: false,
  color: null,
  createdAt: 0,
  updatedAt: 0
})

function isCollapsible(rows: readonly RenderRow[], key: string): boolean {
  return getCollapsibleSectionHeaderKeys(rows).has(key)
}

function emptyProjectRows(repos: Repo[], projectGroups: ProjectGroup[] = [], pending = false) {
  return buildRows(
    'repo',
    [],
    new Map(repos.map((entry) => [entry.id, entry])),
    null,
    new Set(),
    undefined,
    undefined,
    'manual',
    {},
    undefined,
    false,
    undefined,
    projectGroups,
    new Set(repos.map((entry) => entry.id)),
    new Map(),
    new Map(),
    pending ? [{ creationId: 'c1', repoId: 'r1' }] : []
  )
}

describe('getCollapsibleSectionHeaderKeys', () => {
  it('counts a pending create under an empty project header, which its count excludes', () => {
    expect(isCollapsible(emptyProjectRows([repo('r1')]), 'repo:r1')).toBe(false)
    expect(isCollapsible(emptyProjectRows([repo('r1')], [], true), 'repo:r1')).toBe(true)
  })

  it('counts a nested group header under an empty project group but not a following sibling', () => {
    const rows = emptyProjectRows([repo('r1')], [group('g1', null), group('g2', 'g1')])
    expect(isCollapsible(rows, 'project-group:g1')).toBe(true)
    expect(isCollapsible(rows, 'project-group:g2')).toBe(false)
  })

  it('lets an empty host copy collapse a project whose other host copy has rows', () => {
    const local = repo('r1')
    const remote = { ...local, connectionId: 'box' }
    const header: Row = {
      type: 'header',
      key: 'repo:r1',
      count: 0,
      icon: { kind: 'project' },
      repo: local,
      hostRepos: new Map([
        ['local', local],
        ['ssh:box', remote]
      ]),
      hostWorktreeCounts: new Map([['local', 0]])
    }
    const pending: Row = {
      type: 'pending-creation',
      key: 'pending:c1',
      creationId: 'c1',
      repo: local
    }
    const rows = addHostSectionRows({
      rows: [header, pending],
      hostOptions: [
        { id: 'local', kind: 'local', label: 'Local', detail: '', health: 'local' },
        { id: 'ssh:box', kind: 'ssh', label: 'box', detail: '', health: 'available' }
      ],
      workspaceHostScope: 'all',
      visibleWorkspaceHostIds: ['local', 'ssh:box'],
      defaultHostId: 'local',
      localHostLabel: 'Local'
    })
    expect(rows.map((row) => row.type)).toEqual([
      'host-header',
      'header',
      'pending-creation',
      'host-header',
      'header'
    ])
    expect(isCollapsible(rows, 'repo:r1')).toBe(true)
  })
})

describe('toggleSectionHeaderCollapse', () => {
  function toggle(altKey: boolean, collapseKey: string, canToggle: boolean) {
    const ctx = { toggleGroupWithScrollAnchor: vi.fn(), toggleAllProjects: vi.fn() }
    toggleSectionHeaderCollapse({ altKey }, { collapseKey, canToggle }, ctx)
    return ctx
  }

  it('does not store a collapse for a header with nothing to hide', () => {
    const ctx = toggle(false, 'repo:r1', false)
    expect(ctx.toggleGroupWithScrollAnchor).not.toHaveBeenCalled()
    expect(ctx.toggleAllProjects).not.toHaveBeenCalled()
  })

  it('keeps Alt-click on an empty status header a no-op', () => {
    const ctx = toggle(true, getWorkspaceStatusGroupKey('done'), false)
    expect(ctx.toggleGroupWithScrollAnchor).not.toHaveBeenCalled()
    expect(ctx.toggleAllProjects).not.toHaveBeenCalled()
  })

  it('still toggles all projects on Alt-click of an empty project header', () => {
    const ctx = toggle(true, 'repo:r1', false)
    expect(ctx.toggleAllProjects).toHaveBeenCalledOnce()
    expect(ctx.toggleGroupWithScrollAnchor).not.toHaveBeenCalled()
  })
})

function handlers() {
  return {
    toggleGroupWithScrollAnchor: vi.fn(),
    toggleAllProjects: vi.fn(),
    toggleProjectGroupSubtree: vi.fn(() => true)
  }
}

describe('toggleSectionHeaderCollapse project group subtrees', () => {
  it('Alt-click on a group header toggles only that subtree', () => {
    const ctx = handlers()
    toggleSectionHeaderCollapse(
      { altKey: true },
      { collapseKey: 'project-group:work', canToggle: true },
      ctx
    )
    expect(ctx.toggleProjectGroupSubtree).toHaveBeenCalledWith('work')
    expect(ctx.toggleAllProjects).not.toHaveBeenCalled()
    expect(ctx.toggleGroupWithScrollAnchor).not.toHaveBeenCalled()
  })

  it('Alt-click on a project header still toggles all projects', () => {
    const ctx = handlers()
    toggleSectionHeaderCollapse(
      { altKey: true },
      { collapseKey: 'project:api', canToggle: true },
      ctx
    )
    expect(ctx.toggleAllProjects).toHaveBeenCalledOnce()
    expect(ctx.toggleProjectGroupSubtree).not.toHaveBeenCalled()
  })

  it('Alt-click on Ungrouped keeps toggling all projects', () => {
    const ctx = handlers()
    toggleSectionHeaderCollapse(
      { altKey: true },
      { collapseKey: 'project-group:ungrouped', canToggle: true },
      ctx
    )
    expect(ctx.toggleProjectGroupSubtree).not.toHaveBeenCalled()
  })

  it('Alt-click on a group with nothing listed beneath falls back to all projects', () => {
    const ctx = { ...handlers(), toggleProjectGroupSubtree: vi.fn(() => false) }
    toggleSectionHeaderCollapse(
      { altKey: true },
      { collapseKey: 'project-group:empty', canToggle: true },
      ctx
    )
    expect(ctx.toggleProjectGroupSubtree).toHaveBeenCalledWith('empty')
    expect(ctx.toggleAllProjects).toHaveBeenCalledOnce()
    expect(ctx.toggleGroupWithScrollAnchor).not.toHaveBeenCalled()
  })

  it('a plain click folds only the clicked group', () => {
    const ctx = handlers()
    toggleSectionHeaderCollapse(
      { altKey: false },
      { collapseKey: 'project-group:work', canToggle: true },
      ctx
    )
    expect(ctx.toggleGroupWithScrollAnchor).toHaveBeenCalledWith('project-group:work')
    expect(ctx.toggleProjectGroupSubtree).not.toHaveBeenCalled()
  })
})
