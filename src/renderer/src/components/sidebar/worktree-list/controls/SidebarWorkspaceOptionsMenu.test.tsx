// @vitest-environment happy-dom

import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAppStore } from '@/store'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import type { Repo } from '#shared/repository/repo-types'
import { useListedThreads } from '../../threads/unified/use-listed-threads'
import SidebarWorkspaceOptionsMenu from './SidebarWorkspaceOptionsMenu'

const project = (id: string, connectionId?: string): Repo => ({
  id,
  path: `/tmp/${id}`,
  displayName: id,
  badgeColor: '#000000',
  addedAt: 0,
  connectionId
})

function openOptionsMenu(): void {
  render(
    <TooltipProvider>
      <SidebarWorkspaceOptionsMenu />
    </TooltipProvider>
  )
  fireEvent.keyDown(screen.getByRole('button', { name: /^(Workspace|Thread) options/ }), {
    key: 'Enter'
  })
}

afterEach(() => {
  cleanup()
  useAppStore.setState(useAppStore.getInitialState(), true)
})

describe('SidebarWorkspaceOptionsMenu', () => {
  it('opens the client grouping sheet from the menu while the list is empty', async () => {
    useAppStore.setState({ repos: [], projectGroups: [], clientGroupingSheetOpen: false })
    openOptionsMenu()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Group by client…' }))
    expect(await screen.findByRole('dialog', { name: 'Group by client' })).toBeTruthy()
    expect(screen.getByText('Nothing to suggest: every project is already grouped.')).toBeTruthy()
  })

  it.each([
    { list: 'workspace cards', workspaces: true, offered: 1 },
    { list: 'threads alone', workspaces: false, offered: 0 }
  ])(
    'offers the Machines layout $offered time(s) in the new sidebar listing $list',
    async ({ workspaces, offered }) => {
      useAppStore.setState({
        repos: [project('local'), project('remote', 'gpu-vm')],
        settings: {
          ...getDefaultSettings('/home/test'),
          experimentalUnifiedSidebar: true,
          unifiedSidebarView: { workspaces }
        }
      })
      openOptionsMenu()
      await screen.findByRole('menu')
      expect(screen.queryAllByLabelText('Sidebar layout')).toHaveLength(offered)
    }
  )
})

describe('empty projects in the thread list', () => {
  it.each([
    {},
    { showOnlyRunningTerminals: true },
    { showOnlyNeedsYou: true },
    { sidebarFindQuery: 'other' }
  ])('stay listed under %o, which only the workspace list has a control for', (filters) => {
    const empty = project('empty')
    useAppStore.setState({ repos: [empty], worktreesByRepo: { [empty.id]: [] }, ...filters })
    const { result } = renderHook(() => useListedThreads('repo', true))
    expect([...result.current.emptyRepoIds]).toEqual([empty.id])
  })
})
