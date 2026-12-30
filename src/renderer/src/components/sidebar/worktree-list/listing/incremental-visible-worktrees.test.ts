import { describe, expect, it } from 'vitest'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import { NO_HIDDEN_PROJECTS } from '#shared/project/catalog/hidden-projects'
import { indexPendingVmCheckouts } from '#shared/remote-runtime/ephemeral-vm-store/pending-vm-checkouts'
import type { Repo } from '#shared/repository/repo-types'
import { EMPTY_PAIRED_DEVICE_IDS_BY_ENVIRONMENT } from '#shared/workspace-view/workspace-creator-visibility'
import type { Worktree } from '#shared/worktree/types'
import type { VisibleWorktreeOptions } from '@/lib/workspace/sidebar-visibility/compute-visible-worktrees'
import { advanceIncrementalVisibleWorktrees } from './incremental-visible-worktrees'

function makeRepo(id: string, displayName: string): Repo {
  return { id, path: `/repos/${id}`, displayName, badgeColor: '#000', addedAt: 0 }
}

function makeWorktree(overrides: Partial<Worktree> & Pick<Worktree, 'id' | 'repoId'>): Worktree {
  return {
    path: `/repos/${overrides.repoId}/${overrides.id}`,
    head: 'abc1234',
    branch: 'refs/heads/feat',
    isBare: false,
    isMainWorktree: false,
    displayName: overrides.id,
    comment: '',
    linkedIssue: null,
    linkedPR: null,
    linkedLinearIssue: null,
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: 0,
    ...overrides
  }
}

const EMPTY_HIDDEN_VM = indexPendingVmCheckouts([])
const EMPTY_ID_SET: ReadonlySet<string> = new Set()

function makeVisibleOptions(
  repoMap: Map<string, Repo>,
  overrides: Partial<VisibleWorktreeOptions> = {}
): VisibleWorktreeOptions {
  return {
    filterRepoIds: [],
    showSleepingWorkspaces: true,
    tabsByWorktree: null,
    ptyIdsByTabId: null,
    browserTabsByWorktree: null,
    worktreeIdsWithLiveAgent: EMPTY_ID_SET,
    worktreeIdsWithStructuredChat: EMPTY_ID_SET,
    hideDefaultBranchWorkspace: false,
    hideAutomationGeneratedWorkspaces: false,
    hideCliCreatedWorkspaces: false,
    hideDetachedHeadWorkspaces: false,
    hideWorkspacesFromOtherDevices: false,
    pairedDeviceIdsByEnvironment: EMPTY_PAIRED_DEVICE_IDS_BY_ENVIRONMENT,
    alwaysShowDefaultBranchWorkspace: true,
    repoMap,
    hiddenProjects: NO_HIDDEN_PROJECTS,
    workspaceHostScope: 'all',
    visibleWorkspaceHostIds: null,
    defaultHostId: LOCAL_EXECUTION_HOST_ID,
    worktreeLineageById: {},
    preserveLineageParentOrder: false,
    sortedByHostIdentity: true,
    showOnlyRunningTerminals: false,
    terminalHostState: { repos: [], worktreesByRepo: {}, wslHostStatuses: {} },
    ...overrides
  }
}

describe('advanceIncrementalVisibleWorktrees', () => {
  const FORK_OPTION_CHANGES: [string, (base: VisibleWorktreeOptions) => VisibleWorktreeOptions][] =
    [
      ['showOnlyRunningTerminals', (base) => ({ ...base, showOnlyRunningTerminals: true })],
      ['showOnlyNeedsYou', (base) => ({ ...base, showOnlyNeedsYou: true })],
      ['worktreeNeedsYou', (base) => ({ ...base, worktreeNeedsYou: () => true })],
      ['findQuery', (base) => ({ ...base, findQuery: 'w1' })],
      [
        'projectGrouping',
        (base) => ({ ...base, projectGrouping: { projects: [], projectHostSetups: [] } })
      ],
      [
        'terminalHostState',
        (base) => ({
          ...base,
          terminalHostState: { repos: [], worktreesByRepo: {}, wslHostStatuses: {} }
        })
      ]
    ]

  it.each(FORK_OPTION_CHANGES)('recomputes when %s changes', (_name, change) => {
    const repoMap = new Map([['r1', makeRepo('r1', 'Repo One')]])
    const options = makeVisibleOptions(repoMap)
    const w1 = makeWorktree({ id: 'w1', repoId: 'r1' })
    const archived = makeWorktree({ id: 'w2', repoId: 'r1', isArchived: true })
    const sortedIds = ['|w1']
    const cached = advanceIncrementalVisibleWorktrees(
      null,
      { r1: [w1, archived] },
      sortedIds,
      options,
      EMPTY_HIDDEN_VM
    )

    // A hidden-row update reuses the cached array unless the options were seen to differ.
    const next = advanceIncrementalVisibleWorktrees(
      cached,
      { r1: [w1, { ...archived, comment: 'changed' }] },
      sortedIds,
      change(options),
      EMPTY_HIDDEN_VM
    )
    expect(next.visibleWorktrees).not.toBe(cached.visibleWorktrees)
  })
})
