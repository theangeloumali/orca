// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { createTestStore } from '@/store/testing/app-store-test-fixture'
import type { AppState } from '@/store/types'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import { getFolderWorkspaceWorktree } from '#shared/folder-workspaces/folder-workspace-worktree'
import type { ProjectGroup } from '#shared/project/groups/project-group-types'
import type { Repo } from '#shared/repository/repo-types'
import type { WorktreeLineage } from '#shared/worktree/lineage-types'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { useSidebarWorktreeFilters, type SidebarWorktreeFilters } from './use-filters'

let store = createTestStore()
vi.mock('@/store', async () => {
  const { useStore: useBoundStore } = await import('zustand')
  return {
    useAppStore: Object.assign(
      (selector: (s: AppState) => unknown) => useBoundStore(store, selector),
      {
        getState: () => store.getState(),
        subscribe: (listener: () => void) => store.subscribe(listener)
      }
    )
  }
})
vi.mock('@/store/slices/runtime-status/views/runtime-status-owner', () => ({
  readRuntimeStatuses: () => new Map()
}))

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
let container: HTMLDivElement | null = null

afterEach(() => {
  container?.remove()
  container = null
  store = createTestStore()
})

function renderFilters(): SidebarWorktreeFilters {
  let filters: SidebarWorktreeFilters | null = null
  function Probe(): null {
    filters = useSidebarWorktreeFilters()
    return null
  }
  container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  act(() => root.render(<Probe />))
  if (!filters) {
    throw new Error('Probe did not render')
  }
  return filters
}

const app: Repo = {
  id: 'repo-1',
  path: '/repo-1',
  displayName: 'App',
  badgeColor: '#737373',
  addedAt: 1
}
const parent = makeWorktree({
  id: 'repo-1::/w/main',
  repoId: app.id,
  instanceId: 'instance-main',
  path: '/w/main',
  branch: 'refs/heads/main',
  displayName: 'Main'
})
const child = makeWorktree({
  id: 'repo-1::/w/login',
  repoId: app.id,
  instanceId: 'instance-login',
  path: '/w/login',
  branch: 'refs/heads/login',
  displayName: 'Login'
})
const childOfParent: WorktreeLineage = {
  worktreeId: child.id,
  worktreeInstanceId: 'instance-login',
  parentWorktreeId: parent.id,
  parentWorktreeInstanceId: 'instance-main',
  origin: 'orchestration',
  capture: { source: 'orchestration-context', confidence: 'explicit' },
  createdAt: 1
}
const alpha: ProjectGroup = {
  id: 'pg-1',
  name: 'Alpha',
  parentPath: null,
  parentGroupId: null,
  createdFrom: 'manual',
  tabOrder: 0,
  isCollapsed: false,
  color: null,
  createdAt: 1,
  updatedAt: 1
}
const notes = makeFolderWorkspace({ id: 'fw-notes', projectGroupId: alpha.id, name: 'Notes' })

function reveal(target: Parameters<SidebarWorktreeFilters['revealWorkspaceFilters']>[0]): void {
  const filters = renderFilters()
  act(() => filters.revealWorkspaceFilters(target))
}

function seed(sidebarFindQuery: string): void {
  store.setState({
    settings: getDefaultSettings('/home/me'),
    repos: [app],
    worktreesByRepo: { [app.id]: [parent, child] },
    worktreeLineageById: { [child.id]: childOfParent },
    projectGroups: [alpha],
    folderWorkspaces: [notes],
    sidebarFindQuery
  })
}

it('keeps find when revealing a lineage parent it shows for a matching child', () => {
  seed('log')
  reveal(parent)
  expect(store.getState().sidebarFindQuery).toBe('log')
})

it('keeps find when revealing a parent folder it shows for a matching child', () => {
  seed('log')
  const nested = {
    ...child,
    workspaceLineage: { parentWorkspaceKey: folderWorkspaceKey(notes.id) }
  }
  store.setState({ worktreesByRepo: { [app.id]: [parent, nested] }, worktreeLineageById: {} })
  reveal(getFolderWorkspaceWorktree(notes))
  expect(store.getState().sidebarFindQuery).toBe('log')
})

it('clears find when revealing a worktree find itself hides', () => {
  seed('log')
  store.setState({ worktreeLineageById: {} })
  reveal(parent)
  expect(store.getState().sidebarFindQuery).toBe('')
})

it('matches a folder workspace by its name only, as the list does', () => {
  // The worktree matcher reads a project label, "Unknown" for a folder's synthetic repo.
  seed('unknown')
  reveal(getFolderWorkspaceWorktree(notes))
  expect(store.getState().sidebarFindQuery).toBe('')
  seed('note')
  reveal(getFolderWorkspaceWorktree(notes))
  expect(store.getState().sidebarFindQuery).toBe('note')
})
