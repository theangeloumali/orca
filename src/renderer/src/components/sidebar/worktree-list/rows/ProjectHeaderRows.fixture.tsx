import { useRef } from 'react'
import { ConfirmationDialogProvider } from '@/components/dismiss/confirmation/confirmation-dialog'
import { cn } from '@/lib/class-names'
import type { VirtualizedScrollAnchor } from '@/lib/list-interaction/virtualized-scrolling/useVirtualizedScrollAnchor'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { stubBots } from '../../../../component-fixtures/fixture-bots'
import WorktreeList from '../listing/WorktreeList'
import { WorktreeListShortcutKeyboard } from '../navigation/WorktreeListShortcutKeyboard'
import {
  FAILED_TURN,
  seedProjects,
  untitledSessions,
  type ProjectSeed,
  type ProjectWorkspaceSeed
} from './project-rows.test-fixture'

type ProjectRowsOptions = Partial<Parameters<typeof seedProjects>[0]> & {
  width?: number
  height?: string
}

const collapsed = (
  name: string,
  sessions: Omit<ProjectWorkspaceSeed, 'name'> = {}
): ProjectSeed => ({ name, workspaces: [{ name: 'main', ...sessions }] })

const COLLAPSED_PROJECTS: readonly ProjectSeed[] = [
  collapsed('atlas-web', { terminals: untitledSessions(1, { state: 'working' }) }),
  collapsed('billing-service'),
  collapsed('design-tokens', { terminals: untitledSessions(2) }),
  collapsed('email-worker', { chats: untitledSessions(1, FAILED_TURN) }),
  collapsed('field-notes', {
    chats: untitledSessions(1, { state: 'waiting' }),
    terminals: untitledSessions(1)
  }),
  collapsed('game-server', {
    chats: untitledSessions(12, { state: 'working' }),
    terminals: untitledSessions(2)
  }),
  collapsed('infra-scripts', {
    chats: untitledSessions(1, { state: 'working', workingMode: 'monitoring' })
  }),
  collapsed('marketing-and-community-website', { chats: untitledSessions(2) }),
  collapsed('old-experiments', { chats: untitledSessions(1), asleep: true }),
  collapsed('style-guide')
]

const OPENED_PROJECTS: readonly ProjectSeed[] = [
  {
    name: 'atlas-web',
    opened: true,
    workspaces: [
      {
        name: 'main',
        unread: true,
        terminals: ['dev server', 'server logs', 'test watcher', 'database', 'scratch'].map(
          (title) => ({ title })
        )
      },
      {
        name: 'checkout-redesign',
        terminals: [
          { title: 'Rebuild the payment form', agent: { state: 'working' } },
          { title: 'Check the totals', agent: { state: 'working' } },
          { title: 'storybook' }
        ]
      },
      {
        name: 'login-copy',
        terminals: [{ title: 'Which sign-in text should stay?', agent: { state: 'waiting' } }]
      },
      {
        name: 'nightly-report',
        chats: [{ title: 'Send the nightly report', agent: FAILED_TURN }]
      },
      { name: 'search-ideas', chats: [{ title: 'Ranking notes' }, { title: 'Synonyms' }] },
      { name: 'old-spike' }
    ]
  },
  collapsed('billing-service'),
  collapsed('game-server', { terminals: untitledSessions(2, { state: 'working' }) })
]

function ProjectList({ className }: { className: string }): React.JSX.Element {
  const scrollOffsetRef = useRef(0)
  const scrollAnchorRef = useRef<VirtualizedScrollAnchor | null>(null)
  return (
    <div
      className={cn(
        'flex flex-col bg-worktree-sidebar text-worktree-sidebar-foreground',
        className
      )}
    >
      <WorktreeList visible scrollOffsetRef={scrollOffsetRef} scrollAnchorRef={scrollAnchorRef} />
    </div>
  )
}

function projectRows({ width = 300, height = 'h-96', ...seed }: ProjectRowsOptions = {}) {
  return defineFixture({
    width,
    setup: () => {
      stubBots([])
      seedProjects({ projects: COLLAPSED_PROJECTS, ...seed })
    },
    render: () => (
      <ConfirmationDialogProvider>
        <WorktreeListShortcutKeyboard>
          <ProjectList className={height} />
        </WorktreeListShortcutKeyboard>
      </ConfirmationDialogProvider>
    ),
    interact: async (frame) => {
      for (let tries = 0; tries < 400 && !frame.querySelector('.project-header-row'); tries += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 50))
      }
    }
  })
}

function openedRows(cardStyle: 'pr-focused' | 'minimal', options: ProjectRowsOptions = {}) {
  return projectRows({
    projects: OPENED_PROJECTS,
    height: 'h-[760px]',
    settings: {
      experimentalNewWorktreeCardStyle: true,
      experimentalWorktreeCardV2: cardStyle === 'minimal'
    },
    agentLines: 'full',
    ...options
  })
}

export const everyState = projectRows()
export const narrow = projectRows({ width: 220 })
export const phoneWidth = projectRows({ width: 375 })
export const liveOnly = projectRows({ live: true })
export const opened = openedRows('pr-focused')
export const openedNarrow = openedRows('pr-focused', { width: 220 })
export const openedFolded = openedRows('pr-focused', { agentLines: 'compact' })
export const openedMinimal = openedRows('minimal')
export const openedMinimalFolded = openedRows('minimal', { agentLines: 'compact' })
