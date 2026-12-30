import { afterEach, expect, it } from 'vitest'
import { useAppStore } from '@/store/index'
import { makeTab } from '@/store/terminals/testing/terminal-tab.test-fixture'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { computeUnmountedSidebarRows } from './visible-worktrees'

const running = makeFolderWorkspace({ id: 'fw-running', projectGroupId: 'pg-1' })
const idle = makeFolderWorkspace({ id: 'fw-idle', projectGroupId: 'pg-1' })
const runningTabOwner = folderWorkspaceKey(running.id)

function listFolders(showOnlyRunningTerminals: boolean): string[] {
  useAppStore.setState({
    showOnlyRunningTerminals,
    groupBy: 'none',
    projectGroups: [
      {
        id: 'pg-1',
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
    ],
    folderWorkspaces: [running, idle],
    tabsByWorktree: { [runningTabOwner]: [makeTab({ id: 'tab-1', worktreeId: runningTabOwner })] },
    ptyIdsByTabId: { 'tab-1': ['pty-1'] }
  })
  return computeUnmountedSidebarRows()
    .flatMap((row) => (row.type === 'folder-workspace' ? [row.folderWorkspace.id] : []))
    .sort()
}

afterEach(() => useAppStore.setState(useAppStore.getInitialState(), true))

it('keeps idle folder workspaces out of the shortcut rows under Active only', () => {
  expect(listFolders(false)).toEqual(['fw-idle', 'fw-running'])
  expect(listFolders(true)).toEqual(['fw-running'])
})
