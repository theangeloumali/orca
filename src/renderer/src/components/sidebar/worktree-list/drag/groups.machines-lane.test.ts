import { describe, expect, it } from 'vitest'
import type {
  HostHeaderRow,
  HostSectionRow
} from '../../../../../../shared/sidebar-list/hosts/host-section-rows'
import { makeWorktree } from '../../../../store/slices/worktrees/worktree.test-fixture'
import { getWorktreeDragGroups, getWorktreeDragIndexes } from './groups'

const hostHeader: HostHeaderRow = {
  type: 'host-header',
  key: 'host:ssh:box',
  hostId: 'ssh:box',
  kind: 'ssh',
  label: 'box',
  detail: '',
  health: 'available',
  collapsed: false,
  count: 1,
  defaultHostId: 'local'
}

const allHeader: HostSectionRow = {
  type: 'header',
  key: 'all',
  count: 1,
  icon: { kind: 'project' }
}

const allItem: HostSectionRow = {
  type: 'item',
  rowKey: 'all:wt',
  sectionKey: 'all',
  worktree: makeWorktree({ id: 'wt', repoId: 'orca' }),
  repo: undefined,
  depth: 0,
  groupDepth: 0,
  isLastLineageChild: false,
  lineageChildCount: 0
}

describe('Machines lane drag keys', () => {
  it('keys the drag group the way the row indexes key the row', () => {
    const rows = [hostHeader, allHeader, allItem]
    const [group] = getWorktreeDragGroups(rows)
    const { groupKeyByRowKey } = getWorktreeDragIndexes(rows)

    expect(group.key).toBe('all::host:ssh:box')
    expect(groupKeyByRowKey.get('all:wt')).toBe(group.key)
  })
})
