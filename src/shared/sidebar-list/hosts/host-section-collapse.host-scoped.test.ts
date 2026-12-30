import { describe, expect, it } from 'vitest'
import type { Repo } from '../../repository/repo-types'
import type { Worktree } from '../../worktree/types'
import { renderSidebarFeedRows } from '../feed/sidebar-feed-render-rows'
import { planSidebarRows } from '../sidebar-row-plan'
import { hasHostScopedCollapse } from './host-section-collapse'
import type { HostSectionOption } from './host-section-rows'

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

const LOCAL_HOST: HostSectionOption = {
  id: 'local',
  kind: 'local',
  label: 'local',
  detail: '',
  health: 'local'
}
const REMOTE_HOST: HostSectionOption = {
  id: 'ssh:box',
  kind: 'ssh',
  label: 'box',
  detail: '',
  health: 'available'
}
const COLLAPSED_GROUP_KEY = 'project-group:G'

/** The planned rows when project group G is collapsed, for a view that lists these hosts. */
function plannedRowsWithGroupCollapsed(args: {
  hostOptions: HostSectionOption[]
  showHostSections: boolean
}) {
  const repo: Repo = {
    id: 'a',
    path: '/r/a',
    displayName: 'a',
    badgeColor: '#000',
    addedAt: 0,
    projectGroupId: 'G'
  }
  const worktree: Worktree = {
    id: 'a1',
    repoId: 'a',
    path: '/w/a1',
    branch: 'refs/heads/a1',
    head: 'h',
    isBare: false,
    isMainWorktree: false,
    displayName: 'a1',
    comment: '',
    linkedIssue: null,
    linkedPR: null,
    linkedLinearIssue: null,
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: 0
  }
  const plan = planSidebarRows({
    groupBy: 'repo',
    sortBy: 'manual',
    worktrees: [worktree],
    repoMap: new Map([[repo.id, repo]]),
    repos: [repo],
    prGroupOf: () => 'in-progress',
    workspaceStatuses: [],
    projectOrderBy: 'manual',
    lineageById: {},
    worktreeMap: new Map([[worktree.id, worktree]]),
    nestLineage: false,
    projectGroups: [
      {
        id: 'G',
        name: 'G',
        parentPath: null,
        parentGroupId: null,
        createdFrom: 'manual',
        tabOrder: 0,
        isCollapsed: false,
        color: null,
        createdAt: 0,
        updatedAt: 0
      }
    ],
    placeholderRepoIds: new Set(),
    importedWorktreesByRepo: new Map(),
    newExternalWorktreesInboxByRepo: new Map(),
    pendingCreations: [],
    folderWorkspaces: [],
    defaultHostId: 'local',
    pinnedDisplayPolicy: 'single-location',
    filterRepoIds: []
  })
  const view: Parameters<typeof renderSidebarFeedRows>[1] = {
    workspaceHostScope: 'all',
    visibleWorkspaceHostIds: null,
    showHostSections: args.showHostSections,
    defaultHostId: 'local',
    localHostLabel: 'local'
  }
  return renderSidebarFeedRows(
    {
      plan,
      hostScoped: hasHostScopedCollapse(view),
      workspaceHostOrder: [],
      orderedHostOptions: args.hostOptions
    },
    view,
    new Set([COLLAPSED_GROUP_KEY])
  ).rows
}

const hasWorkspaceRow = (rows: ReturnType<typeof plannedRowsWithGroupCollapsed>): boolean =>
  rows.some((row) => row.type === 'item')

describe('Machines-layout deferral of project-group collapse', () => {
  it('defers the collapse once two hosts can draw sections', () => {
    const rows = plannedRowsWithGroupCollapsed({
      hostOptions: [LOCAL_HOST, REMOTE_HOST],
      showHostSections: true
    })
    expect(hasWorkspaceRow(rows)).toBe(true)
  })

  it('applies the collapse at once with one host, where no section draws', () => {
    const rows = plannedRowsWithGroupCollapsed({
      hostOptions: [LOCAL_HOST],
      showHostSections: true
    })
    expect(hasWorkspaceRow(rows)).toBe(false)
  })

  it('applies the collapse at once with Machines sections off', () => {
    const rows = plannedRowsWithGroupCollapsed({
      hostOptions: [LOCAL_HOST, REMOTE_HOST],
      showHostSections: false
    })
    expect(hasWorkspaceRow(rows)).toBe(false)
  })
})
