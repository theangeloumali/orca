import {
  createRepoRowExecutionHostLookup,
  resolveWorktreeExecutionHost,
  type ExecutionHostOwnerRow
} from '#shared/execution-host/worktree-execution-host-resolution'
import { worktreeBelongsToHost } from './repo-host-identity'
import { selectWorktreesByRepo } from '../workspaces/catalog/workspace-record-fields'

type HostScopedWorktree = { hostId?: string }

/** The sidebar's filing rule: an unstamped worktree takes its repo row's host.
 * Unresolved ones (twins that disagree, or no row) stay legacy-local, as before. */
export function createRepoWorktreeHostMatcher(
  repos: readonly ExecutionHostOwnerRow[],
  repoId: string,
  hostId: string
): (worktree: HostScopedWorktree) => boolean {
  const lookup = createRepoRowExecutionHostLookup(repos)
  return (worktree) => {
    const owner = resolveWorktreeExecutionHost(lookup, { repoId, hostId: worktree.hostId })
    return owner.kind === 'resolved'
      ? owner.hostId === hostId
      : worktreeBelongsToHost(worktree, hostId)
  }
}

/** Linked workspaces that leave Orca with this host's project row; the main checkout is the project itself (#17645). */
export function countLinkedRepoWorkspaces(
  state: {
    repos: readonly ExecutionHostOwnerRow[]
    worktreesByRepo: Readonly<
      Record<string, readonly (HostScopedWorktree & { isMainWorktree: boolean })[] | undefined>
    >
  },
  repoId: string,
  hostId: string
): number {
  const ownsWorktree = createRepoWorktreeHostMatcher(state.repos, repoId, hostId)
  return (selectWorktreesByRepo(state)[repoId] ?? []).filter(
    (worktree) => !worktree.isMainWorktree && ownsWorktree(worktree)
  ).length
}
