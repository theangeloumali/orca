// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAppStore } from '@/store'
import { getWorktreeHostIdentity } from '#shared/worktree/host-qualified-identity'
import { forgetExpandedListsForTests } from '../../threads/unified/use-remembered-expansion'
import { makeWorktree } from '../../worktree-card-slot-fixture-seeds'
import { ProjectActivityMarks } from '../../worktree-list/rows/ProjectActivityMarks'
import {
  CARD_STYLES,
  OPEN_SESSION_WORKSPACE,
  renderOpenSessionCard,
  seedOpenSessions,
  type OpenSessionSeed
} from '../activity/open-session-card.test-fixture'
import {
  clearWorktreeAgentExpansionStateForTests,
  expandWorktreeAgentList
} from '../activity/worktree-card-agents-expansion-state'

const FIVE_TERMINALS = ['ssh box', 'logs', 'dev server', 'tests', 'notes'].map((name) => ({ name }))
const FOLDED_AGENTS: OpenSessionSeed = {
  terminals: [
    { name: 'agent one', agent: 'working' },
    { name: 'agent two', agent: 'working' },
    { name: 'dev server' }
  ],
  chats: [{ name: 'chat' }],
  agentLines: 'compact'
}
const listed = (name: string): HTMLElement | null => screen.queryByRole('button', { name })
const counted = (name: string): HTMLElement | null => screen.queryByRole('img', { name })
const unfoldAgents = (): void =>
  act(() => expandWorktreeAgentList(OPEN_SESSION_WORKSPACE.id, undefined))
const toneOf = (container: HTMLElement): string | null =>
  container
    .querySelector('.activity-row[data-worktree-card-surface] [data-activity-tone]')
    ?.getAttribute('data-activity-tone') ?? null
const MOVING = '[data-agent-icon-trace], .agent-state-icon__orbit, [data-agent-spinner]'
const movingIcons = ({ container }: { container: HTMLElement }): number =>
  container.querySelectorAll(MOVING).length
const ONE_WORKING: OpenSessionSeed = {
  terminals: [{ name: 'agent one', agent: 'working' }, { name: 'dev server' }]
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  forgetExpandedListsForTests()
  clearWorktreeAgentExpansionStateForTests()
  useAppStore.setState(useAppStore.getInitialState(), true)
})

describe.each(CARD_STYLES)('%s workspace card color', (_style, settings) => {
  it('is open with only a plain terminal', () => {
    seedOpenSessions({ settings, terminals: [{ name: 'zsh' }] })
    expect(toneOf(renderOpenSessionCard().container)).toBe('open')
  })

  it('is open with only a resting chat', () => {
    seedOpenSessions({ settings, chats: [{ name: 'chat' }] })
    expect(toneOf(renderOpenSessionCard().container)).toBe('open')
  })

  it('is working while an agent works beside plain terminals', () => {
    seedOpenSessions({
      settings,
      terminals: [{ name: 'zsh' }, { name: 'claude', agent: 'working' }]
    })
    expect(toneOf(renderOpenSessionCard().container)).toBe('working')
  })

  it('has none when nothing is open', () => {
    seedOpenSessions({ settings, chats: [{ name: 'chat', asleep: true }] })
    expect(toneOf(renderOpenSessionCard().container)).toBeNull()
  })

  it.each([
    ['a bot worker line', { compactLine: true }],
    ['a workspace open in another window', { windowMarkerLabel: 'Window 2' }]
  ])('has none on %s', (_name, props) => {
    seedOpenSessions({ settings, terminals: [{ name: 'zsh' }] })
    expect(toneOf(renderOpenSessionCard(props).container)).toBeNull()
  })

  it('has none when the status display is turned off', () => {
    seedOpenSessions({ settings, terminals: [{ name: 'zsh' }] })
    useAppStore.setState({ worktreeCardProperties: ['branch'] })
    expect(toneOf(renderOpenSessionCard().container)).toBeNull()
  })

  it('leaves an idle parent without color while its collapsed child works', () => {
    seedOpenSessions({ settings, terminals: [{ name: 'claude', agent: 'working' }] })
    const parent = makeWorktree({ id: 'wt-parent', name: 'parent', agents: [] }, 1)
    const { container } = renderOpenSessionCard({
      worktree: parent,
      lineageChildCount: 1,
      lineageChildRefs: [{ id: OPEN_SESSION_WORKSPACE.id, hostId: 'local' }],
      lineageDescendantIdentities: [getWorktreeHostIdentity(OPEN_SESSION_WORKSPACE)],
      lineageCollapsed: true
    })
    expect(toneOf(container)).toBeNull()
  })

  it('keeps the working color on an unread workspace', () => {
    seedOpenSessions({ settings, terminals: [{ name: 'claude', agent: 'working' }] })
    const worktree = { ...OPEN_SESSION_WORKSPACE, isUnread: true }
    expect(toneOf(renderOpenSessionCard({ worktree }).container)).toBe('working')
  })
})

describe.each(CARD_STYLES)('open sessions listed on a %s card', (_style, settings) => {
  const seed = (sessions: OpenSessionSeed): void => seedOpenSessions({ ...sessions, settings })

  it('names three terminals and folds the rest behind a button', () => {
    seed({ terminals: FIVE_TERMINALS })
    renderOpenSessionCard()
    expect(FIVE_TERMINALS.map(({ name }) => !!listed(name))).toEqual([
      true,
      true,
      true,
      false,
      false
    ])
    const fold = screen.getByRole('button', { name: '2 more terminals' })
    expect(fold.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(fold)
    expect(fold.getAttribute('aria-expanded')).toBe('true')
    expect([!!listed('tests'), !!listed('notes')]).toEqual([true, true])
  })

  it('does not repeat a terminal that has an agent line', () => {
    seed({
      terminals: [{ name: 'claude terminal', agent: 'working' }, { name: 'dev server' }]
    })
    renderOpenSessionCard()
    expect([!!listed('claude terminal'), !!listed('dev server')]).toEqual([false, true])
    expect(counted('2 open terminals')).toBeNull()
  })

  it('folds with the agent list and counts what is folded away', () => {
    seed(FOLDED_AGENTS)
    renderOpenSessionCard()
    expect(listed('dev server')).toBeNull()
    expect([!!counted('3 open terminals'), !!counted('1 open chat')]).toEqual([true, true])
    unfoldAgents()
    expect(listed('dev server')).not.toBeNull()
    expect(counted('3 open terminals')).toBeNull()
  })

  it.each(['compact', 'full'] as const)(
    'announces only agents as items of the %s agent list',
    (agentLines) => {
      seed({ ...FOLDED_AGENTS, agentLines })
      renderOpenSessionCard()
      unfoldAgents()
      const agentList = within(screen.getByRole('tree', { name: 'Agents' }))
      expect(agentList.getAllByRole('treeitem')).toHaveLength(2)
      expect(agentList.queryByRole('status')).toBeNull()
    }
  )
})

describe('open sessions of a workspace', () => {
  it('lists a split terminal once', () => {
    seedOpenSessions({ terminals: [{ name: 'split', ptyIds: ['left', 'right'] }] })
    renderOpenSessionCard()
    expect(screen.getAllByRole('button', { name: 'split' })).toHaveLength(1)
  })

  it('leaves out a terminal that is not running', () => {
    seedOpenSessions({ terminals: [{ name: 'asleep', ptyIds: [] }, { name: 'awake' }] })
    renderOpenSessionCard()
    expect([!!listed('asleep'), !!listed('awake')]).toEqual([false, true])
  })

  it('leaves out a terminal that runs on another computer', () => {
    seedOpenSessions({ terminals: [{ name: 'remote', ptyIds: ['remote:other@@pty-1'] }] })
    renderOpenSessionCard()
    expect(listed('remote')).toBeNull()
  })

  it('does not repeat a terminal whose agent reports an older numeric pane', () => {
    seedOpenSessions({ terminals: [{ name: 'old claude', agent: 'working', paneId: '1' }] })
    renderOpenSessionCard()
    expect(listed('old claude')).toBeNull()
  })

  it.each([
    ['the next line', 'logs', 'dev server'],
    ['the line before it when it was the last', 'dev server', 'logs']
  ])('moves keyboard focus to %s after closing a line', (_name, closed, focused) => {
    const open = FIVE_TERMINALS.slice(0, 3)
    seedOpenSessions({ terminals: open })
    renderOpenSessionCard()
    const line = listed(closed)?.parentElement
    const close = within(line ?? document.body).getByRole('button', { name: 'Close tab' })
    close.focus()
    fireEvent.click(close, { detail: 0 })
    act(() => seedOpenSessions({ terminals: open.filter(({ name }) => name !== closed) }))
    expect(document.activeElement?.getAttribute('aria-label')).toBe(focused)
  })

  it('folds resting chats into one line and leaves out sleeping ones', () => {
    seedOpenSessions({
      chats: [{ name: 'chat one' }, { name: 'chat two' }, { name: 'chat three', asleep: true }]
    })
    renderOpenSessionCard()
    const fold = screen.getByRole('button', { name: '2 resting chats' })
    expect(listed('chat one')).toBeNull()
    fireEvent.click(fold)
    expect([!!listed('chat one'), !!listed('chat two'), !!listed('chat three')]).toEqual([
      true,
      true,
      false
    ])
  })

  it('drops a terminal that closes while the list is unfolded', () => {
    seedOpenSessions({ terminals: FIVE_TERMINALS })
    renderOpenSessionCard()
    fireEvent.click(screen.getByRole('button', { name: '2 more terminals' }))
    act(() => seedOpenSessions({ terminals: FIVE_TERMINALS.slice(0, 4) }))
    expect(listed('notes')).toBeNull()
    expect(listed('1 more terminal')?.getAttribute('aria-expanded')).toBe('true')
  })

  it('leaves the list to the Unified sidebar when that is on', () => {
    seedOpenSessions({
      terminals: [{ name: 'dev server' }],
      settings: { experimentalUnifiedSidebar: true }
    })
    renderOpenSessionCard()
    expect(listed('dev server')).toBeNull()
  })

  it('unfolds every drawn copy of the workspace and stays unfolded when drawn again', () => {
    seedOpenSessions({ terminals: FIVE_TERMINALS })
    renderOpenSessionCard()
    renderOpenSessionCard()
    fireEvent.click(screen.getAllByRole('button', { name: '2 more terminals' })[0])
    expect(screen.getAllByRole('button', { name: 'notes' })).toHaveLength(2)
    cleanup()
    renderOpenSessionCard()
    expect(listed('notes')).not.toBeNull()
  })
})

describe.each(CARD_STYLES)('moving icons on a %s card', (_style, settings) => {
  it('moves only the icon of the working agent', () => {
    seedOpenSessions({ ...ONE_WORKING, settings })
    expect(movingIcons(renderOpenSessionCard())).toBe(1)
  })

  it('moves one icon while the agents are folded and one per agent when unfolded', () => {
    seedOpenSessions({ ...FOLDED_AGENTS, settings })
    const card = renderOpenSessionCard()
    expect(movingIcons(card)).toBe(1)
    unfoldAgents()
    expect(movingIcons(card)).toBe(2)
  })

  it('moves nothing with Reduce Motion on', () => {
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: media.includes('reduce'),
      media,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }))
    seedOpenSessions({ ...ONE_WORKING, settings })
    expect(movingIcons(renderOpenSessionCard())).toBe(0)
  })

  it('moves one icon on a workspace open in another window', () => {
    seedOpenSessions({ ...FOLDED_AGENTS, settings })
    expect(movingIcons(renderOpenSessionCard({ windowMarkerOwnerKey: 'window-2' }))).toBe(1)
  })
})

const PROJECT_SCOPE = new Map([['local' as const, [OPEN_SESSION_WORKSPACE.id]]])

function renderMarks(still: boolean): HTMLElement {
  seedOpenSessions({ terminals: [{ name: 'agent one', agent: 'working' }] })
  return render(
    <TooltipProvider>
      <ProjectActivityMarks scope={PROJECT_SCOPE} still={still} />
    </TooltipProvider>
  ).container
}

describe('project row icon', () => {
  it('moves while the project is collapsed', () => {
    expect(renderMarks(false).querySelectorAll('[data-agent-icon-trace]')).toHaveLength(1)
  })

  it('holds still while the project is open, and keeps its label', () => {
    expect(renderMarks(true).querySelectorAll('[data-agent-icon-trace]')).toHaveLength(0)
    expect(screen.queryByRole('img', { name: 'Working' })).not.toBeNull()
  })
})
