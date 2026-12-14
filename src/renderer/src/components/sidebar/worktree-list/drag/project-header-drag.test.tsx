// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import React, { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import { useRepoHeaderDrag } from './project-header-drag'
import { canDragProjectGroupHeader, canDragProjectHeader } from './project-header-drag-start'

const project = (overrides: Partial<Repo> = {}): Repo => ({
  id: 'orca',
  path: '/orca',
  displayName: 'orca',
  badgeColor: '',
  addedAt: 0,
  ...overrides
})
const localOrca = project()
const m1Orca = project({ executionHostId: 'runtime:m1' })
const ownerHostIdById = new Map<string, string | null>([
  ['work', 'local'],
  ['m1-group', 'runtime:m1']
])

type HarnessProps = {
  anchor: Repo
  registration: Repo
  liveRepos: readonly Repo[]
  usesProjectGroupOrdering?: boolean
  ownerHostIdById?: ReadonlyMap<string, string | null>
  groupId?: string
  /** Lays the group header's virtual row out here while it is drawn pinned at 100. */
  pinnedRowStart?: number
  onCommitRepoOrder?: (ids: string[]) => void
  onCommitProjectGroupOrder?: (project: Repo, groupId: string | null, order: number) => void
  onToggle?: () => void
}

function DragHarness(props: HarnessProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const drag = useRepoHeaderDrag({
    orderedRepoIds: props.liveRepos.map((repo) => repo.id),
    sidebarRepoHeaderIdsByBucket: new Map([['ungrouped', [props.anchor.id]]]),
    repoById: new Map([[props.anchor.id, props.anchor]]),
    getLiveRepos: () => props.liveRepos,
    usesProjectGroupOrdering: props.usesProjectGroupOrdering ?? true,
    onCommitRepoOrder: props.onCommitRepoOrder ?? vi.fn(),
    onCommitProjectGroupOrder: props.onCommitProjectGroupOrder ?? vi.fn(),
    onCommitRootProjectOrder: vi.fn(),
    projectGroupOwnerHostIdByGroupId: props.ownerHostIdById ?? ownerHostIdById,
    getScrollContainer: () => containerRef.current
  })
  return (
    <div ref={containerRef}>
      <div
        data-testid="virtual-row"
        data-worktree-virtual-row
        data-worktree-virtual-row-start={props.pinnedRowStart ?? 100}
      >
        <div
          data-testid="group-header"
          data-project-group-header-id={props.groupId ?? 'work'}
          data-project-group-header-bucket="root"
          data-project-group-header-index="0"
        />
      </div>
      <div
        role="button"
        onPointerDown={(event) => drag.onHandlePointerDown(event, props.anchor, props.registration)}
        onClick={props.onToggle}
      >
        <span data-repo-header-drag-handle>orca</span>
      </div>
      <output>{drag.state.draggingRepoId ?? 'idle'}</output>
    </div>
  )
}

// The group header spans 100–130, so its nest band is 109–121.
function renderHarness(props: HarnessProps): void {
  render(<DragHarness {...props} />)
  vi.spyOn(screen.getByTestId('group-header'), 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 100, 200, 30)
  )
  vi.spyOn(screen.getByTestId('virtual-row'), 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 100, 200, 30)
  )
}

function dragHandleTo(clientY: number): void {
  fireEvent.pointerDown(screen.getByText('orca'), { button: 0, pointerId: 1, clientY: 0 })
  fireEvent.pointerMove(window, { pointerId: 1, buttons: 1, clientY })
  fireEvent.pointerUp(window, { pointerId: 1, buttons: 0, clientY })
}

describe('canDragProjectHeader', () => {
  const headerDrag = (groupOwners: [string, string | null][]) => ({
    canReorderRepoHeaders: true,
    projectGroupOwnerHostIdByGroupId: new Map(groupOwners),
    sidebarRepoHeaderIdsByBucket: new Map([['group:work', ['orca']]])
  })

  it('lets a project alone in its group move while groups exist', () => {
    expect(
      canDragProjectHeader({
        headerDrag: headerDrag([['work', 'local']]),
        project: localOrca,
        bucketKey: 'group:work',
        rootProjectHeaderCount: undefined
      })
    ).toBe(true)
  })

  it('keeps a lone project still when there are no groups to file it into', () => {
    expect(
      canDragProjectHeader({
        headerDrag: headerDrag([]),
        project: localOrca,
        bucketKey: 'group:work',
        rootProjectHeaderCount: 1
      })
    ).toBe(false)
  })

  it("keeps a lone remote project still when only this computer's groups exist", () => {
    expect(
      canDragProjectHeader({
        headerDrag: headerDrag([['work', 'local']]),
        project: m1Orca,
        bucketKey: 'group:work',
        rootProjectHeaderCount: 1
      })
    ).toBe(false)
  })
})

describe('canDragProjectGroupHeader', () => {
  const headerDrag = (canNestProjectGroupHeaders: boolean) => ({
    canReorderProjectGroupHeaders: true,
    canNestProjectGroupHeaders,
    sidebarProjectGroupHeaderIdsByBucket: new Map([['root', ['work']]])
  })
  const args = { groupId: 'work', bucketKey: 'root', rootProjectHeaderCount: undefined }

  it('lets a lone group move when it can nest into another group', () => {
    expect(canDragProjectGroupHeader({ headerDrag: headerDrag(true), ...args })).toBe(true)
  })

  it('keeps a lone group still without drag-to-nest', () => {
    expect(canDragProjectGroupHeader({ headerDrag: headerDrag(false), ...args })).toBe(false)
  })

  it('lets a group with a root sibling move', () => {
    const withSibling = { ...args, rootProjectHeaderCount: 2 }
    expect(canDragProjectGroupHeader({ headerDrag: headerDrag(false), ...withSibling })).toBe(true)
  })
})

describe('useRepoHeaderDrag session wiring', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('starts a drag for a lone project once groups exist', () => {
    renderHarness({ anchor: localOrca, registration: localOrca, liveRepos: [localOrca] })
    fireEvent.pointerDown(screen.getByText('orca'), { button: 0, pointerId: 1, clientY: 0 })
    fireEvent.pointerMove(window, { pointerId: 1, buttons: 1, clientY: 40 })
    expect(screen.getByRole('status').textContent).toBe('orca')
  })

  it('does not arm a lone project without groups', () => {
    renderHarness({
      anchor: localOrca,
      registration: localOrca,
      liveRepos: [localOrca],
      usesProjectGroupOrdering: false,
      ownerHostIdById: new Map()
    })
    fireEvent.pointerDown(screen.getByText('orca'), { button: 0, pointerId: 1, clientY: 0 })
    fireEvent.pointerMove(window, { pointerId: 1, buttons: 1, clientY: 40 })
    expect(screen.getByRole('status').textContent).toBe('idle')
  })

  it("does not arm a lone remote project when only this computer's groups exist", () => {
    renderHarness({
      anchor: m1Orca,
      registration: m1Orca,
      liveRepos: [m1Orca],
      ownerHostIdById: new Map([['work', 'local']])
    })
    fireEvent.pointerDown(screen.getByText('orca'), { button: 0, pointerId: 1, clientY: 0 })
    fireEvent.pointerMove(window, { pointerId: 1, buttons: 1, clientY: 40 })
    expect(screen.getByRole('status').textContent).toBe('idle')
  })

  it('files the project into the group under the pointer instead of reordering', () => {
    const onCommitRepoOrder = vi.fn()
    const onCommitProjectGroupOrder = vi.fn()
    renderHarness({
      anchor: localOrca,
      registration: localOrca,
      liveRepos: [localOrca],
      onCommitRepoOrder,
      onCommitProjectGroupOrder
    })
    dragHandleTo(115)
    expect(onCommitProjectGroupOrder).toHaveBeenCalledWith(localOrca, 'work', expect.any(Number))
    expect(onCommitRepoOrder).not.toHaveBeenCalled()
  })

  it('files into a pinned group header where it is drawn, not where its row is laid out', () => {
    const onCommitProjectGroupOrder = vi.fn()
    renderHarness({
      anchor: localOrca,
      registration: localOrca,
      liveRepos: [localOrca],
      pinnedRowStart: 600,
      onCommitProjectGroupOrder
    })
    dragHandleTo(115)
    expect(onCommitProjectGroupOrder).toHaveBeenCalledWith(localOrca, 'work', expect.any(Number))
  })

  it("files the clicked machine's copy, not the header's anchor copy", () => {
    const onCommitProjectGroupOrder = vi.fn()
    renderHarness({
      anchor: localOrca,
      registration: m1Orca,
      liveRepos: [localOrca, m1Orca],
      groupId: 'm1-group',
      onCommitProjectGroupOrder
    })
    dragHandleTo(115)
    expect(onCommitProjectGroupOrder).toHaveBeenCalledWith(m1Orca, 'm1-group', expect.any(Number))
  })

  it('keeps the collapse click below the drag threshold and swallows it past it', () => {
    const onToggle = vi.fn()
    renderHarness({ anchor: localOrca, registration: localOrca, liveRepos: [localOrca], onToggle })
    dragHandleTo(2)
    fireEvent.click(screen.getByText('orca'))
    expect(onToggle).toHaveBeenCalledTimes(1)
    dragHandleTo(40)
    fireEvent.click(screen.getByText('orca'))
    expect(onToggle).toHaveBeenCalledTimes(1)
  })
})

function makeRepo(id: string): Repo {
  return {
    id,
    path: `/repos/${id}`,
    displayName: id,
    badgeColor: '#000000',
    addedAt: 1
  }
}

function makeRect(top: number, height: number): DOMRect {
  return {
    x: 0,
    y: top,
    top,
    left: 0,
    right: 240,
    bottom: top + height,
    width: 240,
    height,
    toJSON: () => ({})
  }
}

function pointerEvent(
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  init: {
    pointerId: number
    pointerType: string
    button?: number
    buttons?: number
    clientX?: number
    clientY?: number
  }
): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: init.pointerId,
    pointerType: init.pointerType,
    button: init.button ?? 0,
    buttons: init.buttons ?? 0,
    clientX: init.clientX ?? 20,
    clientY: init.clientY ?? 14
  })
}

function setupHarness(repos: readonly Repo[]) {
  const onCommitRepoOrder = vi.fn()
  const onCommitProjectGroupOrder = vi.fn()
  const orderedRepoIds = repos.map((repo) => repo.id)
  const sidebarRepoHeaderIdsByBucket = new Map([['ungrouped', orderedRepoIds]])
  const repoById = new Map(repos.map((repo) => [repo.id, repo]))
  let draggingRepoId: string | null = null

  function Harness(): React.JSX.Element {
    const scrollRef = useRef<HTMLDivElement | null>(null)
    const { state, onHandlePointerDown } = useRepoHeaderDrag({
      orderedRepoIds,
      sidebarRepoHeaderIdsByBucket,
      repoById,
      getLiveRepos: () => repos,
      usesProjectGroupOrdering: false,
      onCommitRepoOrder,
      onCommitProjectGroupOrder,
      onCommitRootProjectOrder: vi.fn(),
      projectGroupOwnerHostIdByGroupId: new Map(),
      getScrollContainer: () => scrollRef.current
    })
    draggingRepoId = state.draggingRepoId

    return (
      <div ref={scrollRef} data-testid="scroll-container">
        {repos.map((repo, index) => (
          <div
            key={repo.id}
            data-repo-header-id={repo.id}
            data-repo-header-index={index}
            data-repo-header-bucket="ungrouped"
            data-repo-header-drag-handle=""
            onPointerDown={(event) => onHandlePointerDown(event, repo, repo)}
          >
            <div data-repo-header-drag-handle="">{repo.displayName}</div>
          </div>
        ))}
      </div>
    )
  }

  const rendered = render(<Harness />)
  const container = rendered.getByTestId('scroll-container')
  container.getBoundingClientRect = () => makeRect(0, 200)
  Object.defineProperty(container, 'scrollHeight', { value: 200, configurable: true })
  Object.defineProperty(container, 'clientHeight', { value: 200, configurable: true })

  const headers = repos.map((repo, index) => {
    const header = container.querySelector<HTMLElement>(`[data-repo-header-id="${repo.id}"]`)!
    header.getBoundingClientRect = () => makeRect(index * 28, 28)
    return header
  })

  return { headers, onCommitRepoOrder, getDraggingRepoId: () => draggingRepoId }
}

describe('useRepoHeaderDrag WSLg pointer handoff', () => {
  afterEach(cleanup)

  it('commits reorder when mouse pointerdown receives pen motion with a different pointerId and mouse pointerup', () => {
    const { headers, onCommitRepoOrder } = setupHarness([makeRepo('repo-1'), makeRepo('repo-2')])

    act(() => {
      headers[0]!.dispatchEvent(
        pointerEvent('pointerdown', {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          buttons: 1,
          clientY: 14
        })
      )
    })
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointermove', {
          pointerId: 3,
          pointerType: 'pen',
          buttons: 1,
          clientY: 50
        })
      )
    })
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointerup', {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          buttons: 0,
          clientY: 50
        })
      )
    })

    expect(onCommitRepoOrder).toHaveBeenCalledWith(['repo-2', 'repo-1'])
  })

  it('commits reorder when pointerup arrives on the adopted pen pointerId', () => {
    const { headers, onCommitRepoOrder } = setupHarness([makeRepo('repo-1'), makeRepo('repo-2')])

    act(() => {
      headers[0]!.dispatchEvent(
        pointerEvent('pointerdown', {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          buttons: 1,
          clientY: 14
        })
      )
    })
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointermove', {
          pointerId: 3,
          pointerType: 'pen',
          buttons: 1,
          clientY: 50
        })
      )
    })
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointerup', {
          pointerId: 3,
          pointerType: 'pen',
          button: 0,
          buttons: 0,
          clientY: 50
        })
      )
    })

    expect(onCommitRepoOrder).toHaveBeenCalledWith(['repo-2', 'repo-1'])
  })

  it('ignores pen hover without primary button and isolates a second pen pointerId after adoption', () => {
    const { headers, onCommitRepoOrder } = setupHarness([
      makeRepo('repo-1'),
      makeRepo('repo-2'),
      makeRepo('repo-3')
    ])

    act(() => {
      headers[0]!.dispatchEvent(
        pointerEvent('pointerdown', {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          buttons: 1,
          clientY: 14
        })
      )
    })
    // Unrelated pen hover with buttons=0 must neither promote nor cancel the armed mouse session.
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointermove', {
          pointerId: 9,
          pointerType: 'pen',
          buttons: 0,
          clientY: 80
        })
      )
    })
    // Adopt pen pointerId 3 at repo-2's slot, then send a different pen pointerId 4 at repo-3.
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointermove', {
          pointerId: 3,
          pointerType: 'pen',
          buttons: 1,
          clientY: 50
        })
      )
    })
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointermove', {
          pointerId: 4,
          pointerType: 'pen',
          buttons: 1,
          clientY: 80
        })
      )
    })
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointerup', {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          buttons: 0,
          clientY: 50
        })
      )
    })

    expect(onCommitRepoOrder).toHaveBeenCalledWith(['repo-2', 'repo-1', 'repo-3'])
  })

  it('cancels an adopted pen drag on pointercancel without committing', () => {
    const { headers, onCommitRepoOrder, getDraggingRepoId } = setupHarness([
      makeRepo('repo-1'),
      makeRepo('repo-2')
    ])

    act(() => {
      headers[0]!.dispatchEvent(
        pointerEvent('pointerdown', {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          buttons: 1,
          clientY: 14
        })
      )
    })
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointermove', {
          pointerId: 3,
          pointerType: 'pen',
          buttons: 1,
          clientY: 50
        })
      )
    })
    expect(getDraggingRepoId()).toBe('repo-1')
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointercancel', {
          pointerId: 3,
          pointerType: 'pen'
        })
      )
    })
    expect(getDraggingRepoId()).toBeNull()
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointerup', {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          buttons: 0,
          clientY: 50
        })
      )
    })

    expect(onCommitRepoOrder).not.toHaveBeenCalled()
  })

  it('keeps pen and touch drags isolated to their initiating pointerId', () => {
    const { headers, onCommitRepoOrder } = setupHarness([makeRepo('repo-1'), makeRepo('repo-2')])

    act(() => {
      headers[0]!.dispatchEvent(
        pointerEvent('pointerdown', {
          pointerId: 3,
          pointerType: 'pen',
          button: 0,
          buttons: 1,
          clientY: 14
        })
      )
    })
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointermove', {
          pointerId: 4,
          pointerType: 'pen',
          buttons: 1,
          clientY: 50
        })
      )
    })
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointerup', {
          pointerId: 3,
          pointerType: 'pen',
          button: 0,
          buttons: 0,
          clientY: 14
        })
      )
    })

    act(() => {
      headers[0]!.dispatchEvent(
        pointerEvent('pointerdown', {
          pointerId: 2,
          pointerType: 'touch',
          button: 0,
          buttons: 1,
          clientY: 14
        })
      )
    })
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointermove', {
          pointerId: 5,
          pointerType: 'pen',
          buttons: 1,
          clientY: 50
        })
      )
    })
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointerup', {
          pointerId: 2,
          pointerType: 'touch',
          button: 0,
          buttons: 0,
          clientY: 14
        })
      )
    })

    expect(onCommitRepoOrder).not.toHaveBeenCalled()

    // Normal same-ID pen drag still commits.
    act(() => {
      headers[0]!.dispatchEvent(
        pointerEvent('pointerdown', {
          pointerId: 3,
          pointerType: 'pen',
          button: 0,
          buttons: 1,
          clientY: 14
        })
      )
    })
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointermove', {
          pointerId: 3,
          pointerType: 'pen',
          buttons: 1,
          clientY: 50
        })
      )
    })
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointerup', {
          pointerId: 3,
          pointerType: 'pen',
          button: 0,
          buttons: 0,
          clientY: 50
        })
      )
    })

    expect(onCommitRepoOrder).toHaveBeenCalledWith(['repo-2', 'repo-1'])
  })

  it('does not adopt an independent pen pointerdown during a mouse drag while preserving move-only WSLg handoff', () => {
    const { headers, onCommitRepoOrder, getDraggingRepoId } = setupHarness([
      makeRepo('repo-1'),
      makeRepo('repo-2'),
      makeRepo('repo-3')
    ])

    act(() => {
      headers[0]!.dispatchEvent(
        pointerEvent('pointerdown', {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          buttons: 1,
          clientY: 14
        })
      )
    })
    // Independent pen contact elsewhere in the window must not be adopted, move, or commit the mouse drag.
    act(() => {
      document.body.dispatchEvent(
        pointerEvent('pointerdown', {
          pointerId: 7,
          pointerType: 'pen',
          button: 0,
          buttons: 1,
          clientY: 14
        })
      )
      window.dispatchEvent(
        pointerEvent('pointermove', {
          pointerId: 7,
          pointerType: 'pen',
          buttons: 1,
          clientY: 80
        })
      )
    })
    expect(getDraggingRepoId()).toBeNull()
    act(() => {
      document.body.dispatchEvent(
        pointerEvent('pointerup', {
          pointerId: 7,
          pointerType: 'pen',
          button: 0,
          buttons: 0,
          clientY: 80
        })
      )
    })
    expect(onCommitRepoOrder).not.toHaveBeenCalled()

    // A subsequent move-only WSLg pen handoff (no pointerdown) still drives and commits the active drag.
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointermove', {
          pointerId: 3,
          pointerType: 'pen',
          buttons: 1,
          clientY: 50
        })
      )
    })
    expect(getDraggingRepoId()).toBe('repo-1')
    act(() => {
      window.dispatchEvent(
        pointerEvent('pointerup', {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          buttons: 0,
          clientY: 50
        })
      )
    })

    expect(onCommitRepoOrder).toHaveBeenCalledWith(['repo-2', 'repo-1', 'repo-3'])
  })
})
