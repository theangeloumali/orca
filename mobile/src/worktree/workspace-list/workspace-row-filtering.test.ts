import { describe, expect, it } from 'vitest'
import { NO_WORKSPACE_ROW_FILTERS } from '../../../../src/shared/workspace-view/workspace-row-filters'
import type { Worktree } from './workspace-list-types'
import { filterWorktrees, isListNarrowed } from './workspace-row-filtering'
import { getWorktreeRowIdentity } from '../row-presentation/worktree-host-row-identity'

function row(worktreeId: string, overrides: Partial<Worktree> = {}): Worktree {
  return {
    workspaceKind: 'git',
    worktreeId,
    repoId: 'repo-1',
    repo: 'orca',
    branch: 'feature',
    displayName: worktreeId,
    path: `/tmp/${worktreeId}`,
    liveTerminalCount: 0,
    hasAttachedPty: false,
    unread: false,
    isPinned: false,
    linkedPR: null,
    status: 'inactive',
    agents: [],
    ...overrides
  }
}

const ACTIVE_ONLY = { ...NO_WORKSPACE_ROW_FILTERS, showOnlyRunningTerminals: true }

describe('filterWorktrees under Active only', () => {
  const idleFolder = row('folder-idle', { workspaceKind: 'folder-workspace' })
  const runningChild = row('wt-running', { liveTerminalCount: 1 })
  const idle = row('wt-idle')

  it('keeps an idle folder workspace that a listed row nests under', () => {
    const nesting = new Map([[getWorktreeRowIdentity(idleFolder), [runningChild]]])
    const shown = filterWorktrees(
      [idleFolder, runningChild, idle],
      ACTIVE_ONLY,
      '',
      new Map(),
      undefined,
      nesting
    )
    expect(shown.map((w) => w.worktreeId)).toEqual(['folder-idle', 'wt-running'])
  })

  it('drops an idle folder workspace with nothing listed beneath it', () => {
    const nesting = new Map([[getWorktreeRowIdentity(idleFolder), [idle]]])
    const shown = filterWorktrees(
      [idleFolder, runningChild, idle],
      ACTIVE_ONLY,
      '',
      new Map(),
      undefined,
      nesting
    )
    expect(shown.map((w) => w.worktreeId)).toEqual(['wt-running'])
  })

  it('drops a row whose host counts no live terminal and keeps one that counts some', () => {
    const counted = row('wt-counted', { liveTerminalCount: 2 })
    const shown = filterWorktrees([idle, counted], ACTIVE_ONLY, '')
    expect(shown.map((w) => w.worktreeId)).toEqual(['wt-counted'])
  })

  it('keeps a row whose only session is an open chat', () => {
    const chatOnly = row('wt-chat', { hasOpenChat: true })
    const shown = filterWorktrees([idle, chatOnly], ACTIVE_ONLY, '')
    expect(shown.map((w) => w.worktreeId)).toEqual(['wt-chat'])
  })

  it('keeps a row whose host lost contact with its terminal, as the feed does', () => {
    const lostContact = row('wt-lost', { unverifiableTerminalCount: 1 })
    const shown = filterWorktrees([idle, lostContact], ACTIVE_ONLY, '')
    expect(shown.map((w) => w.worktreeId)).toEqual(['wt-lost'])
  })
})

describe('filterWorktrees find', () => {
  it('matches the branch name without its refs/heads/ prefix, like desktop', () => {
    const branchRow = row('wt-1', { branch: 'refs/heads/feature/login' })
    const shown = filterWorktrees([branchRow], NO_WORKSPACE_ROW_FILTERS, 'heads')
    expect(shown).toEqual([])
    expect(filterWorktrees([branchRow], NO_WORKSPACE_ROW_FILTERS, 'feature/login')).toEqual([
      branchRow
    ])
  })
})

describe('filterWorktrees under Needs you', () => {
  it('keeps only the workspaces whose agent waits on you', () => {
    const waiting = row('wt-waiting', { status: 'permission' })
    const working = row('wt-working', { status: 'working' })
    const shown = filterWorktrees(
      [waiting, working, row('wt-idle')],
      { ...NO_WORKSPACE_ROW_FILTERS, showOnlyNeedsYou: true },
      ''
    )
    expect(shown.map((w) => w.worktreeId)).toEqual(['wt-waiting'])
  })

  it('drops an idle folder workspace unless a waiting row nests under it, like desktop', () => {
    const waiting = row('wt-waiting', { status: 'permission' })
    const parent = row('folder-parent', { workspaceKind: 'folder-workspace' })
    const idleFolder = row('folder-idle', { workspaceKind: 'folder-workspace' })
    const nesting = new Map([[getWorktreeRowIdentity(parent), [waiting]]])
    const shown = filterWorktrees(
      [parent, waiting, idleFolder],
      { ...NO_WORKSPACE_ROW_FILTERS, showOnlyNeedsYou: true },
      '',
      new Map(),
      undefined,
      nesting
    )
    expect(shown.map((w) => w.worktreeId)).toEqual(['folder-parent', 'wt-waiting'])
  })

  it("keeps an older desktop's rows beside a newer desktop's waiting row", () => {
    const legacy = row('wt-legacy', { status: undefined, agents: undefined })
    const waiting = row('wt-waiting', { status: 'permission' })
    const working = row('wt-working', { status: 'working' })
    const shown = filterWorktrees(
      [legacy, waiting, working],
      { ...NO_WORKSPACE_ROW_FILTERS, showOnlyNeedsYou: true },
      ''
    )
    expect(shown.map((w) => w.worktreeId)).toEqual(['wt-legacy', 'wt-waiting'])
  })

  it('keeps every row from a desktop that sends no agent state', () => {
    const legacy = row('wt-legacy', { status: undefined, agents: undefined })
    const shown = filterWorktrees(
      [legacy],
      { ...NO_WORKSPACE_ROW_FILTERS, showOnlyNeedsYou: true },
      ''
    )
    expect(shown.map((w) => w.worktreeId)).toEqual(['wt-legacy'])
  })
})

describe('isListNarrowed', () => {
  it('treats a search, Live or Needs you as narrowing, so empty groups drop out', () => {
    expect(isListNarrowed('', NO_WORKSPACE_ROW_FILTERS)).toBe(false)
    expect(isListNarrowed('api', NO_WORKSPACE_ROW_FILTERS)).toBe(true)
    expect(
      isListNarrowed('', { ...NO_WORKSPACE_ROW_FILTERS, showOnlyRunningTerminals: true })
    ).toBe(true)
    expect(isListNarrowed('', { ...NO_WORKSPACE_ROW_FILTERS, showOnlyNeedsYou: true })).toBe(true)
  })
})
