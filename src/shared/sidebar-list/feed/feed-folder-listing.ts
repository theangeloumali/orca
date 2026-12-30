import type { Worktree } from '../../worktree/types'
import { getFolderWorkspaceWorktree } from '../../folder-workspaces/folder-workspace-worktree'
import { selectVisibleFolderWorkspaces } from '../folders/visible-folder-workspaces'
import { resolveFeedFolderScope } from '../project-window-folder-scope'

type FolderListingArgs = Parameters<typeof selectVisibleFolderWorkspaces>[0]

/** Upstream's folder scope; outside a project window the fork's listing rules (Active only, other devices) pick folders. */
export function resolveFeedFolderListing(
  args: Omit<Parameters<typeof resolveFeedFolderScope>[0], 'hideWorkspacesFromOtherDevices'> & {
    filters: FolderListingArgs['filters']
    hasRunningTerminal: (row: Worktree) => boolean
    listedWorktrees: FolderListingArgs['listedWorktrees']
    lineageParentIdentities: FolderListingArgs['lineageParentIdentities']
  }
): ReturnType<typeof resolveFeedFolderScope> {
  const scope = resolveFeedFolderScope({
    ...args,
    hideWorkspacesFromOtherDevices: args.filters.hideWorkspacesFromOtherDevices
  })
  if (args.projectWindowScope) {
    return scope
  }
  const visibleFolderWorkspaces = selectVisibleFolderWorkspaces({
    folderWorkspaces: args.folderWorkspaces,
    projectGroups: args.projectGroups,
    filters: args.filters,
    visibleHostIdSet: args.visibleHostIdSet,
    defaultHostId: args.defaultHostId,
    pairedDeviceIdsByEnvironment: args.pairedDeviceIdsByEnvironment,
    botListedIdentities: args.botListedWorktreeIdentities,
    hasRunningTerminal: (folder) => args.hasRunningTerminal(getFolderWorkspaceWorktree(folder)),
    listedWorktrees: args.listedWorktrees,
    lineageParentIdentities: args.lineageParentIdentities
  })
  return { ...scope, visibleFolderWorkspaces }
}
