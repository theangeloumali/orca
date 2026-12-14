import { isWorktreeRetiredByRemoval } from '../../../../../../shared/worktree/removal/removal-visibility'
import {
  getWorktreeExecutionHostId,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { TerminalTab } from '../../../../../../shared/workspace-layout/terminal-tab-types'
import type { WorkspaceRowFactReader } from '../../../../../../shared/workspace-view/workspace-row-filters'
import {
  isAutomationGeneratedWorkspace,
  isCliCreatedWorkspace,
  isDefaultBranchWorkspace,
  isDetachedHeadWorkspace
} from '../../../../../../shared/worktree/visibility/workspace-kinds'
import { isWorkspaceOwnedBySomeoneElse } from '../../../../../../shared/workspace-view/workspace-creator-visibility'
import type { Worktree } from '../../../../../../shared/worktree/types'
import {
  hiddenProjectRowFacts,
  type HiddenProjects
} from '../../../../../../shared/project/catalog/hidden-projects'
import {
  MAIN_WINDOW_KEY,
  workspaceIdentityOf
} from '../../../../../../shared/window-ownership/window-claims'
import {
  isWorkspaceOwnedByOtherWindow,
  type WindowOwnershipLookup
} from '../../../../../../shared/window-ownership/window-ownership-lookup'
import { isInactiveWorkspace } from '@/lib/workspace/activity/worktree-activity-state'
import { hasLiveTerminalOnHost, type TerminalHostState } from './live-terminal-on-host'

export type DesktopWorkspaceRowFactInputs = {
  repoMap: ReadonlyMap<string, Repo>
  /** indexHiddenProjects over every repo row; repoMap keeps one row per id. */
  hiddenProjects: HiddenProjects
  defaultHostId: ExecutionHostId
  pairedDeviceIdsByEnvironment: ReadonlyMap<string, string>
  tabsByWorktree: Record<string, Pick<TerminalTab, 'id'>[]> | null
  ptyIdsByTabId?: Record<string, string[]> | null
  worktreeIdsWithLivePty?: ReadonlySet<string>
  browserTabsByWorktree?: Record<string, { id: string }[]> | null
  worktreeIdsWithLiveAgent: ReadonlySet<string>
  worktreeIdsWithStructuredChat?: ReadonlySet<string>
  /** Rows in a PTY-rebind grace window; read as unverifiable, never as asleep (#15996). */
  sleepingSweepExemptWorktreeIds?: ReadonlySet<string>
  /** Wired only while Needs you is on; absent keeps every row. */
  worktreeNeedsYou?: (worktree: Worktree) => boolean
  /** A twin id's PTY counts only on the machine it runs on, as on the header badge. */
  terminalHostState: TerminalHostState
  /** Foreign-owned workspaces have their tabs evicted from this window's store, so never read as asleep. */
  windowOwnership?: WindowOwnershipLookup
  thisWindowKey?: string
}

/** The slice of the agent-status projection that ranks a workspace's attention. */
export type WorktreeAttentionSource = {
  attention: (worktreeId: string, lastActivityAt?: number, now?: number) => { cls: number }
}

// Smart sort's class 1 is the sidebar's own "needs you" (active-only-summary-selector.ts).
const NEEDS_YOU_ATTENTION_CLASS = 1

/** Reads a worktree or a folder: key; folders carry no lastActivityAt. */
export type WorkspaceNeedsYouReader = (
  workspace: Pick<Worktree, 'id'> & Partial<Pick<Worktree, 'lastActivityAt'>>
) => boolean

export function createWorktreeNeedsYouReader(
  projection: WorktreeAttentionSource,
  now: number
): WorkspaceNeedsYouReader {
  return (workspace) =>
    projection.attention(workspace.id, workspace.lastActivityAt, now).cls ===
    NEEDS_YOU_ATTENTION_CLASS
}

export function buildDesktopWorkspaceRowFactReader(
  inputs: DesktopWorkspaceRowFactInputs
): WorkspaceRowFactReader<Worktree> {
  const hostId = (worktree: Worktree): ExecutionHostId | null => {
    const repo = inputs.repoMap.get(worktree.repoId)
    return repo ? getWorktreeExecutionHostId(worktree, repo, inputs.defaultHostId) : null
  }
  const ownership = inputs.windowOwnership
  const thisWindowKey = inputs.thisWindowKey ?? MAIN_WINDOW_KEY
  const checkOtherWindowOwner =
    ownership !== undefined &&
    (thisWindowKey === MAIN_WINDOW_KEY
      ? ownership.hasNonMainOwners
      : ownership.primaryClaimByWindowKey.has(thisWindowKey))
  return {
    isArchived: (worktree) => worktree.isArchived || isWorktreeRetiredByRemoval(worktree),
    ...hiddenProjectRowFacts(inputs.hiddenProjects),
    isFolderWorkspace: (worktree) => worktree.id.length > 7 && worktree.id.startsWith('folder:'),
    repoId: (worktree) => worktree.repoId,
    hostId,
    isOtherClient: (worktree) =>
      isWorkspaceOwnedBySomeoneElse(worktree, inputs.pairedDeviceIdsByEnvironment),
    isDefaultBranch: (worktree) =>
      isDefaultBranchWorkspace(worktree, inputs.repoMap.get(worktree.repoId)),
    isAutomationCreated: isAutomationGeneratedWorkspace,
    isCliCreated: isCliCreatedWorkspace,
    isDetachedHead: isDetachedHeadWorkspace,
    isMainWorktree: (worktree) => worktree.isMainWorktree,
    needsYou: inputs.worktreeNeedsYou,
    hasRunningTerminal: (worktree) =>
      hasLiveTerminalOnHost(
        inputs.terminalHostState,
        inputs.tabsByWorktree ?? {},
        inputs.ptyIdsByTabId ?? {},
        worktree.id,
        hostId(worktree) ?? inputs.defaultHostId
      ),
    isSleeping: (worktree) => {
      if (
        checkOtherWindowOwner &&
        isWorkspaceOwnedByOtherWindow(
          ownership,
          workspaceIdentityOf(
            getWorktreeExecutionHostId(
              worktree,
              inputs.repoMap.get(worktree.repoId),
              inputs.defaultHostId
            ),
            worktree.id
          ),
          thisWindowKey
        )
      ) {
        return false
      }
      return (
        inputs.sleepingSweepExemptWorktreeIds?.has(worktree.id) !== true &&
        isInactiveWorkspace(
          worktree.id,
          inputs.tabsByWorktree,
          inputs.ptyIdsByTabId,
          inputs.browserTabsByWorktree,
          inputs.worktreeIdsWithLiveAgent,
          inputs.worktreeIdsWithStructuredChat,
          inputs.worktreeIdsWithLivePty
        )
      )
    }
  }
}
