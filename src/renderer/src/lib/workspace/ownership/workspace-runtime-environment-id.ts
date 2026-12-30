import type { AppState } from '../../../store/types'
import { parseExecutionHostId } from '#shared/execution-host/execution-host'
import { workspaceOwnerHostId, type workspaceRowOwnerKeys } from './workspace-row-owner-host'

export function selectWorkspaceRuntimeEnvironmentId(
  state: Pick<AppState, (typeof workspaceRowOwnerKeys)[number]>,
  worktreeId: string | null | undefined
): string | null {
  const host = worktreeId ? parseExecutionHostId(workspaceOwnerHostId(state, worktreeId)) : null
  return host?.kind === 'runtime' ? host.environmentId : null
}
