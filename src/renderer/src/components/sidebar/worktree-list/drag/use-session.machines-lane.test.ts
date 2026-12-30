// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { HostHeaderRow, HostSectionRow } from '#shared/sidebar-list/hosts/host-section-rows'
import { composeWorktreeHostIdentity } from '#shared/worktree/host-qualified-identity'
import { makeWorktree } from '../../../../store/slices/worktrees/worktree.test-fixture'
import type { WorktreeRowGeometry } from '../viewport/use-row-geometry'
import { getWorktreeDragGroupKeys } from './groups'
import { useWorktreeDragSession } from './use-session'
import { getWorktreeDragUnitGroups } from './worktree-drag-units'
import type { WorktreeSidebarDragSession } from './worktree-sidebar-drag-autoscroll'

const hostHeader: HostHeaderRow = {
  type: 'host-header',
  key: 'host:ssh:box',
  hostId: 'ssh:box',
  kind: 'ssh',
  label: 'box',
  detail: '',
  health: 'available',
  collapsed: false,
  count: 2,
  defaultHostId: 'local'
}

function itemRow(id: string): HostSectionRow {
  return {
    type: 'item',
    rowKey: `all:${id}`,
    sectionKey: 'all',
    worktree: makeWorktree({ id, repoId: 'orca' }),
    repo: undefined,
    depth: 0,
    groupDepth: 0,
    isLastLineageChild: false,
    lineageChildCount: 0
  }
}

const rows: HostSectionRow[] = [
  hostHeader,
  { type: 'header', key: 'all', count: 2, icon: { kind: 'project' } },
  itemRow('a'),
  itemRow('b')
]

describe('Machines lane drag session', () => {
  it('resolves the lane unit group for a drag and previews a drop', () => {
    const groupKeyByRowKey = getWorktreeDragGroupKeys(rows)
    const sourceGroupKey = groupKeyByRowKey.get('all:a')!
    const identity = (id: string) => composeWorktreeHostIdentity(undefined, id)
    const geometry: WorktreeRowGeometry = {
      groupKeyByRowKey,
      getUnits: () => getWorktreeDragUnitGroups(rows),
      getRects: () => [],
      getRanges: () => ({ byRow: new Map(), byGroup: new Map() }),
      keepsParent: () => false,
      captureParentRetention: () => undefined
    }
    const scrollRef = {
      current: Object.assign(document.createElement('div'), { scrollTop: 0 })
    }
    const { result } = renderHook(() => useWorktreeDragSession({ rows, scrollRef, geometry }))
    const session: WorktreeSidebarDragSession = {
      draggingWorktreeId: identity('a'),
      sourceGroupKey,
      draggedIds: ['a'],
      pickedCopies: [{ id: 'a', hostId: undefined }],
      draggedCopies: [{ id: 'a', hostId: undefined }],
      reorderDraggedIds: ['a'],
      reorderDraggedKeys: [identity('a')],
      reorderUnitDraggedKeys: [identity('a')],
      rects: [
        { worktreeId: identity('a'), groupIndex: 0, top: 0, bottom: 20 },
        { worktreeId: identity('b'), groupIndex: 1, top: 26, bottom: 46 }
      ],
      grab: null,
      anchor: null
    }
    result.current.worktreeDragSessionRef.current = session

    expect(result.current.computeWorktreeDrop(40)).not.toBeNull()
  })
})
