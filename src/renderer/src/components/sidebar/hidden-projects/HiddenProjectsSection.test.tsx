// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import { repo, worktree } from '../worktree-list/grouping/worktree-list-groups-test-fixtures'
import type { Repo } from '#shared/repository/repo-types'
import HiddenProjectsSection from './HiddenProjectsSection'
import HiddenProjectsSectionSurface from './HiddenProjectsSectionSurface'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

const DAY_MS = 24 * 60 * 60 * 1000
// Fixed clock so idle ages never depend on when the test runs.
const NOW = Date.UTC(2026, 10, 22, 12)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

function project(id: string, extra: Partial<Repo> = {}): Repo {
  return { ...repo, id, displayName: id, addedAt: NOW - 400 * DAY_MS, ...extra }
}

function workspaceFor(repoId: string, idleDays: number): typeof worktree {
  return {
    ...worktree,
    id: `${repoId}::main`,
    repoId,
    lastActivityAt: NOW - idleDays * DAY_MS
  }
}

function setProjects(repos: Repo[], idleDaysByRepo: Record<string, number>): void {
  useAppStore.setState({
    repos,
    worktreesByRepo: Object.fromEntries(
      Object.entries(idleDaysByRepo).map(([repoId, days]) => [repoId, [workspaceFor(repoId, days)]])
    ),
    lastVisitedAtByWorktreeId: {},
    updateRepo: async (repoId, updates) => {
      useAppStore.setState((state) => ({
        repos: state.repos.map((entry) =>
          entry.id === repoId ? { ...entry, hiddenAt: updates.hiddenAt ?? undefined } : entry
        )
      }))
      return true
    }
  })
}

const hiddenIds = (): string[] =>
  useAppStore
    .getState()
    .repos.filter((entry) => typeof entry.hiddenAt === 'number')
    .map((entry) => entry.id)

const uiSet = vi.fn(async () => undefined)

describe('HiddenProjectsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.assign(window, { api: { ui: { set: uiSet } } })
    useAppStore.setState({ dismissedIdleProjectsKey: null })
  })
  afterEach(cleanup)

  it('shows one unnamed Archive section when only this computer has archived projects', () => {
    setProjects([project('anno', { hiddenAt: 2 }), project('civ', { hiddenAt: 1 })], { anno: 94 })
    render(<HiddenProjectsSectionSurface />)
    const toggle = screen.getByRole('button', { name: 'Archive · 2' })
    fireEvent.click(toggle)
    expect(screen.getByText('94d')).toBeTruthy()
  })

  it('points aria-controls at the list only while it is open, with the note outside it', () => {
    setProjects([project('anno', { hiddenAt: 2 })], {})
    render(<HiddenProjectsSectionSurface />)
    const toggle = screen.getByRole('button', { name: 'Archive · 1' })
    expect(toggle.hasAttribute('aria-controls')).toBe(false)
    fireEvent.click(toggle)
    const list = screen.getByRole('list', { name: 'Archive · 1' })
    expect(toggle.getAttribute('aria-controls')).toBe(list.id)
    expect(list.textContent).not.toContain('Nothing is deleted.')
    expect(screen.getByText('Nothing is deleted.').tagName).toBe('P')
  })

  it('folds archived projects into one section per machine', () => {
    setProjects(
      [project('anno', { hiddenAt: 2 }), project('remote', { connectionId: 'box', hiddenAt: 1 })],
      {}
    )
    render(<HiddenProjectsSectionSurface />)
    const toggles = screen.getAllByRole('button', { name: /^Archive · / })
    expect(toggles).toHaveLength(2)
    expect(toggles[0].textContent).toMatch(/· 1$/)
    expect(toggles[1].textContent).toMatch(/· 1$/)
    expect(toggles[0].textContent).not.toBe(toggles[1].textContent)
  })

  it('restores an archived project', async () => {
    setProjects([project('anno', { hiddenAt: 2 })], {})
    render(<HiddenProjectsSectionSurface />)
    fireEvent.click(screen.getByRole('button', { name: 'Archive · 1' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Restore anno' }))
    })
    expect(hiddenIds()).toEqual([])
  })

  it('offers to archive exactly the projects idle 30+ days', async () => {
    setProjects(
      [project('busy'), project('stale'), project('empty'), project('new', { addedAt: NOW })],
      {
        busy: 2,
        stale: 31
      }
    )
    render(<HiddenProjectsSectionSurface />)
    expect(screen.getByText('2 projects idle 30+ days')).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Archive them' }))
    })
    expect(hiddenIds()).toEqual(['stale', 'empty'])
  })

  it('dismisses the idle suggestion without archiving', () => {
    setProjects([project('stale')], { stale: 40 })
    render(<HiddenProjectsSectionSurface />)
    expect(screen.getByText('1 project idle 30+ days')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss idle projects suggestion' }))
    expect(screen.queryByText('1 project idle 30+ days')).toBeNull()
    expect(hiddenIds()).toEqual([])
  })

  it('keeps the idle suggestion dismissed across remounts until the idle set changes', () => {
    setProjects([project('stale')], { stale: 40 })
    const first = render(<HiddenProjectsSectionSurface />)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss idle projects suggestion' }))
    const dismissedKey = useAppStore.getState().dismissedIdleProjectsKey
    expect(dismissedKey).toBeTruthy()
    expect(uiSet).toHaveBeenCalledWith({ dismissedIdleProjectsKey: dismissedKey })
    first.unmount()
    render(<HiddenProjectsSectionSurface />)
    expect(screen.queryByText('1 project idle 30+ days')).toBeNull()
    act(() => setProjects([project('stale'), project('older')], { stale: 40, older: 50 }))
    expect(screen.getByText('2 projects idle 30+ days')).toBeTruthy()
  })
})

describe('HiddenProjectsSection wrapper', () => {
  afterEach(cleanup)

  it('skips the lazy surface with no projects and loads it once any are listed', async () => {
    setProjects([], {})
    const empty = render(<HiddenProjectsSection />)
    expect(empty.container.innerHTML).toBe('')
    empty.unmount()

    // A project id no earlier case dismissed, since the store outlives each case.
    setProjects([project('dormant')], { dormant: 40 })
    render(<HiddenProjectsSection />)
    expect(await screen.findByText('1 project idle 30+ days')).toBeTruthy()
  })

  it('lists the Archive only in the main window', async () => {
    setProjects([project('tucked', { hiddenAt: 1 })], {})
    Object.assign(window, { api: { ui: { set: uiSet }, ownership: { windowKind: 'project' } } })
    const second = render(<HiddenProjectsSection />)
    await act(async () => {})
    expect(second.container.innerHTML).toBe('')
    second.unmount()

    Object.assign(window, { api: { ui: { set: uiSet } } })
    render(<HiddenProjectsSection />)
    expect(await screen.findByRole('button', { name: 'Archive · 1' })).toBeTruthy()
  })

  it('skips the lazy surface when every project is recent and visible', async () => {
    setProjects([project('fresh', { addedAt: NOW })], { fresh: 1 })
    const { container } = render(<HiddenProjectsSection />)
    await act(async () => {})
    expect(container.innerHTML).toBe('')
  })
})
