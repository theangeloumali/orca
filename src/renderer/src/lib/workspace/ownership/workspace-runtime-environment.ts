import { useAppStoreFieldsWhen } from '../../../store/use-app-store-keys'
import { workspaceRowOwnerKeys } from './workspace-row-owner-host'
import { selectWorkspaceRuntimeEnvironmentId } from './workspace-runtime-environment-id'

export function useWorkspaceRuntimeEnvironmentId(
  worktreeId: string | null | undefined
): string | null {
  return useAppStoreFieldsWhen(
    Boolean(worktreeId),
    workspaceRowOwnerKeys,
    (state) => selectWorkspaceRuntimeEnvironmentId(state, worktreeId),
    null
  )
}
