import { expect, it } from 'vitest'
import { getDefaultWorkspaceSession } from '#shared/orca-profiles/constants'
import { getFolderWorkspaceWorktree } from '#shared/folder-workspaces/folder-workspace-worktree'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import type { Tab } from '#shared/workspace-layout/tab-groups/tab-types'
import { folderWorkspacePsSummary } from './folder-workspace-ps-summary'
import { applyRuntimeWorktreePsSessionActivity } from './runtime-worktree-ps-activity'

const folderRow = getFolderWorkspaceWorktree({
  id: 'folder-1',
  projectGroupId: 'group-1',
  name: 'Notes',
  folderPath: '/tmp/notes',
  linkedTask: null,
  comment: '',
  isArchived: false,
  isUnread: false,
  isPinned: false,
  sortOrder: 0,
  lastActivityAt: 0,
  createdAt: 0,
  updatedAt: 0
})
const chatTab: Tab = {
  id: 'tab-chat',
  entityId: 'session-1',
  groupId: 'group-tabs',
  worktreeId: folderRow.id,
  contentType: 'agent-session',
  agentSessionAgent: 'claude',
  label: 'Chat',
  customLabel: null,
  color: null,
  sortOrder: 0,
  createdAt: 0
}

function hasOpenChatWith(
  sleptAt: number | undefined,
  hostId: ExecutionHostId = 'local'
): boolean | undefined {
  const summary = { ...folderWorkspacePsSummary(folderRow, 'Group'), hostId }
  applyRuntimeWorktreePsSessionActivity({
    store: {
      getWorkspaceSession: () => ({
        ...getDefaultWorkspaceSession(),
        unifiedTabs: { [folderRow.id]: [{ ...chatTab, executionHostId: hostId }] }
      })
    },
    summaries: new Map([[folderRow.id, summary]]),
    repoById: new Map(),
    ptysById: new Map(),
    tabs: new Map(),
    paneOf: () => ({ tabId: null, paneKey: null, recordedAtGraphSequence: 0 }),
    getTerminalHandlesForPty: () => [],
    readChatStatus: () => ({ sleptAt }),
    getSummary: () => summary
  })
  return summary.hasOpenChat
}

it('tells a phone that a workspace with no terminal has an open chat', () => {
  expect(hasOpenChatWith(undefined)).toBe(true)
})

it('leaves the fact off while the only chat is asleep', () => {
  expect(hasOpenChatWith(1_000)).toBeUndefined()
})

it('reads the sleep mark of a chat that works on another machine', () => {
  expect(hasOpenChatWith(1_000, 'ssh:box')).toBeUndefined()
  expect(hasOpenChatWith(undefined, 'ssh:box')).toBe(true)
})

it("never reads this computer's sleep mark for a chat on a paired computer", () => {
  expect(hasOpenChatWith(1_000, 'runtime:paired-computer')).toBe(true)
})
