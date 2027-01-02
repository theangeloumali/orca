import {
  isExecutionHostForWorktree,
  resolveQualifiedWorktreeExecutionOwner
} from '@/lib/workspace/ownership/qualified-worktree-execution-owner'
import type { AppState } from '@/store/types'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import {
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import { getPtyExecutionHost } from '#shared/terminal/pty/lifecycle/terminal-execution-host'
import type { FolderWorkspace } from '#shared/folder-workspaces/folder-workspace-types'
import type { ProjectGroup } from '#shared/project/groups/project-group-types'
import { getFolderWorkspaceExecutionHostIdForRows } from '#shared/sidebar-list/hosts/host-filtering'
import { folderWorkspaceKey, parseWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import type { OpenChatHostsByWorktreeId } from './visible-worktree-activity-inputs'
import { isWslHostStopped, ptyOutlivesStoppedHost } from './stopped-workspace-host'

export type TerminalHostState = Parameters<typeof isExecutionHostForWorktree>[0] &
  Pick<AppState, 'wslHostStatuses'>

function stoppedWslEnvironmentOf(
  state: TerminalHostState,
  worktreeId: string,
  hostId: ExecutionHostId
): string | null {
  const host = parseExecutionHostId(hostId)
  const environmentId =
    host?.kind === 'runtime'
      ? host.environmentId
      : resolveQualifiedWorktreeExecutionOwner(
          selectWorktreesByRepo(state),
          state.repos,
          worktreeId,
          hostId
        )?.worktree.runtimeOwnerEnvironmentId?.trim()
  return environmentId && isWslHostStopped(state, environmentId) ? environmentId : null
}

export function createLivePtyCheck(
  state: TerminalHostState,
  worktreeId: string,
  hostId: ExecutionHostId
): (ptyId: string) => boolean {
  const stoppedHost = stoppedWslEnvironmentOf(state, worktreeId, hostId)
  return (ptyId) =>
    ptyOutlivesStoppedHost(ptyId, stoppedHost) &&
    isExecutionHostForWorktree(
      state,
      worktreeId,
      hostId,
      getPtyExecutionHost(ptyId) ?? LOCAL_EXECUTION_HOST_ID
    )
}

export function countLiveTerminalsOnHost(
  state: TerminalHostState,
  terminalTabs: Readonly<Record<string, readonly { id: string }[]>>,
  ptyIdsByTabId: Readonly<Record<string, readonly string[]>>,
  worktreeId: string,
  hostId: ExecutionHostId
): number {
  const ptyIds = (terminalTabs[worktreeId] ?? []).flatMap((tab) => ptyIdsByTabId[tab.id] ?? [])
  return ptyIds.length === 0
    ? 0
    : ptyIds.filter(createLivePtyCheck(state, worktreeId, hostId)).length
}

export function hasLiveTerminalOnHost(
  ...terminalQuery: Parameters<typeof countLiveTerminalsOnHost>
): boolean {
  return countLiveTerminalsOnHost(...terminalQuery) > 0
}

export type OpenSessionSources = {
  terminalTabs: Readonly<Record<string, readonly { id: string }[]>>
  livePtyIdsByTabId: Readonly<Record<string, readonly string[]>>
  openChatHostsByWorktreeId: OpenChatHostsByWorktreeId
}

export function createOpenChatCheck(
  state: TerminalHostState,
  worktreeId: string,
  hostId: ExecutionHostId
): (chatHost: ExecutionHostId | null) => boolean {
  if (stoppedWslEnvironmentOf(state, worktreeId, hostId)) {
    return () => false
  }
  const isFolderWorkspace = parseWorkspaceKey(worktreeId)?.type === 'folder'
  const unnamedChatHost = isFolderWorkspace
    ? hostId
    : (resolveQualifiedWorktreeExecutionOwner(selectWorktreesByRepo(state), state.repos, worktreeId)
        ?.hostId ?? LOCAL_EXECUTION_HOST_ID)
  return (chatHost) =>
    isExecutionHostForWorktree(state, worktreeId, hostId, chatHost ?? unnamedChatHost)
}

export function countOpenChatsOnHost(
  state: TerminalHostState,
  openChatHostsByWorktreeId: OpenChatHostsByWorktreeId,
  worktreeId: string,
  hostId: ExecutionHostId
): number {
  const chatHosts = openChatHostsByWorktreeId.get(worktreeId)
  return chatHosts ? chatHosts.filter(createOpenChatCheck(state, worktreeId, hostId)).length : 0
}

export function hasOpenSessionOnHost(
  state: TerminalHostState,
  sources: OpenSessionSources,
  worktreeId: string,
  hostId: ExecutionHostId
): boolean {
  return (
    hasLiveTerminalOnHost(
      state,
      sources.terminalTabs,
      sources.livePtyIdsByTabId,
      worktreeId,
      hostId
    ) || countOpenChatsOnHost(state, sources.openChatHostsByWorktreeId, worktreeId, hostId) > 0
  )
}

export function hasFolderOpenSessionOnHost(
  state: TerminalHostState,
  sources: OpenSessionSources,
  folderRow: {
    folder: FolderWorkspace
    projectGroups: readonly ProjectGroup[]
    defaultHostId: ExecutionHostId
  }
): boolean {
  const { folder, projectGroups, defaultHostId } = folderRow
  const hostId = getFolderWorkspaceExecutionHostIdForRows({
    folderWorkspace: folder,
    projectGroup: projectGroups.find((group) => group.id === folder.projectGroupId),
    defaultHostId
  })
  return hasOpenSessionOnHost(state, sources, folderWorkspaceKey(folder.id), hostId)
}
