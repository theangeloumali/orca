import { describe, expect, it } from 'vitest'
import {
  activeWorkspaceRowFilterKeys,
  filterFolderWorkspacesForListingRules,
  filterWorkspaceRows,
  NO_WORKSPACE_ROW_FILTERS,
  type WorkspaceRowFactReader
} from './workspace-row-filters'
import { activityHasOpenSession } from '../sidebar-list/feed-facts/workspace-activity-facts'

type Row = { id: string; running: boolean; main?: boolean; folder?: boolean }

const read: WorkspaceRowFactReader<Row> = {
  isArchived: () => false,
  isInHiddenProject: () => false,
  isProjectHidden: () => false,
  isFolderWorkspace: (row) => row.folder === true,
  repoId: () => 'repo-1',
  hostId: () => 'local',
  isOtherClient: () => false,
  isDefaultBranch: (row) => row.main === true,
  isAutomationCreated: () => false,
  isCliCreated: () => false,
  isDetachedHead: () => false,
  isMainWorktree: (row) => row.main === true,
  isSleeping: (row) => !row.running,
  hasOpenSession: (row) => row.running
}

const activeOnly = { ...NO_WORKSPACE_ROW_FILTERS, showOnlyRunningTerminals: true }
const ids = (rows: Row[]): string[] => rows.map((row) => row.id)

describe('showOnlyRunningTerminals', () => {
  it('keeps a row with a live terminal and drops one without', () => {
    const rows = [
      { id: 'live', running: true },
      { id: 'dead', running: false }
    ]
    expect(ids(filterWorkspaceRows(rows, activeOnly, read))).toEqual(['live'])
  })

  it('gives the main checkout no exemption', () => {
    const rows = [{ id: 'main', running: false, main: true }]
    expect(filterWorkspaceRows(rows, activeOnly, read)).toEqual([])
  })

  it('also drops a folder workspace with nothing running', () => {
    const rows = [{ id: 'folder', running: false, folder: true }]
    expect(filterWorkspaceRows(rows, activeOnly, read)).toEqual([])
  })

  it('keeps every row while off', () => {
    const rows = [{ id: 'dead', running: false, main: true }]
    expect(ids(filterWorkspaceRows(rows, NO_WORKSPACE_ROW_FILTERS, read))).toEqual(['dead'])
  })

  it('counts as an active filter so Clear filters resets it', () => {
    expect(activeWorkspaceRowFilterKeys(activeOnly)).toEqual(['showOnlyRunningTerminals'])
  })
})

describe('filterFolderWorkspacesForListingRules', () => {
  type Folder = { id: string; running: boolean }
  const folders: Folder[] = [
    { id: 'idle', running: false },
    { id: 'live', running: true }
  ]
  const lineage = (listedRowIdentities: string[] = [], parents: Record<string, string> = {}) => ({
    hasOpenSession: (folder: Folder) => folder.running,
    identityOf: (folder: Folder) => folder.id,
    listedRowIdentities,
    parentIdentityOf: (identity: string): string | undefined => parents[identity]
  })
  const keep = (rows: readonly Folder[], read = lineage()): string[] =>
    ids([...filterFolderWorkspacesForListingRules(rows, activeOnly, read)])

  it('keeps only folder workspaces with a running terminal while on', () => {
    expect(keep(folders)).toEqual(['live'])
  })

  it('keeps every folder workspace while off', () => {
    expect(
      filterFolderWorkspacesForListingRules(folders, NO_WORKSPACE_ROW_FILTERS, lineage())
    ).toBe(folders)
  })

  it('keeps an idle folder that a listed running row nests under', () => {
    expect(keep(folders, lineage(['wt-1'], { 'wt-1': 'idle' }))).toEqual(['idle', 'live'])
  })

  it('drops a folder that fails Needs you or find, keeping one a listed row nests under', () => {
    const read = {
      ...lineage(['wt-1'], { 'wt-1': 'idle' }),
      needsYou: (folder: Folder) => folder.id !== 'live',
      matchesFind: (folder: Folder) => folder.id !== 'idle'
    }
    const needsYouOn = { ...NO_WORKSPACE_ROW_FILTERS, showOnlyNeedsYou: true }
    expect(ids([...filterFolderWorkspacesForListingRules(folders, needsYouOn, read)])).toEqual([
      'idle'
    ])
    const findOnly = { ...read, listedRowIdentities: [], needsYou: undefined }
    expect(
      ids([...filterFolderWorkspacesForListingRules(folders, NO_WORKSPACE_ROW_FILTERS, findOnly)])
    ).toEqual(['live'])
  })

  it('keeps an idle parent folder above a running child folder', () => {
    const nested = [
      { id: 'parent', running: false },
      { id: 'child', running: true }
    ]
    expect(keep(nested, lineage([], { child: 'parent' }))).toEqual(['parent', 'child'])
  })

  it('stays finite when parent links form a cycle', () => {
    expect(keep(folders, lineage(['wt-1'], { 'wt-1': 'idle', idle: 'wt-1' }))).toEqual([
      'idle',
      'live'
    ])
  })
})

describe('activityHasOpenSession', () => {
  const idle = { terminal: null, browser: false, structuredChat: false, agent: null }

  it('reads a live terminal as running', () => {
    expect(activityHasOpenSession({ ...idle, terminal: 'live' })).toBe(true)
  })

  it('keeps a lost-contact terminal it cannot judge', () => {
    expect(activityHasOpenSession({ ...idle, terminal: 'unverifiable' })).toBe(true)
  })

  it('reads an open chat as open, with no terminal', () => {
    expect(activityHasOpenSession({ ...idle, structuredChat: true })).toBe(true)
  })

  it('reads no session, or no listed activity, as not open', () => {
    expect(activityHasOpenSession(idle)).toBe(false)
    expect(activityHasOpenSession(undefined)).toBe(false)
  })
})
