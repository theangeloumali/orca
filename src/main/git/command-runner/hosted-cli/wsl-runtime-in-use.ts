import { resolveLocalAccountRuntimeTarget } from '../../../../shared/agent-accounts/local-account-runtime'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../shared/execution-host/execution-host'
import {
  getWorkspaceRuntimePreference,
  normalizeGlobalWindowsRuntimeDefault
} from '../../../../shared/execution-host/project-runtime-preference'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { splitWorktreeId } from '../../../../shared/worktree/id'
import {
  wslDistroOf,
  type AskProject,
  type AskRepo
} from '../../../../shared/wsl-move/wsl-drive-runtime-ask'

type WslRuntimeInUseStore = {
  getProjects: () => readonly AskProject[]
  getRepos: () => readonly AskRepo[]
  getAllWorktreeMeta: () => Readonly<Record<string, unknown>>
  getSettings: () => Pick<
    GlobalSettings,
    'localWindowsRuntimeDefault' | 'localAccountRuntime' | 'localAccountWslDistro'
  >
}

/** Whether any project workspace, or the agent account, still runs in WSL on this machine. */
export function isAnyWslRuntimeInUse(store: WslRuntimeInUseStore): boolean {
  const settings = store.getSettings()
  if (resolveLocalAccountRuntimeTarget(settings, 'win32').runtime === 'wsl') {
    return true
  }
  const globalDefault = normalizeGlobalWindowsRuntimeDefault(settings.localWindowsRuntimeDefault)
  const pathsByRepo = localWorkspacePathsByRepo(store)
  return store.getProjects().some((project) => {
    const workspacePaths = project.sourceRepoIds.flatMap((id) => pathsByRepo.get(id) ?? [])
    // A project with no saved runtime follows its workspaces: one in a WSL share runs in that distro.
    return [undefined, ...workspacePaths].some(
      (path) =>
        wslDistroOf(
          {
            ...project,
            localWindowsRuntimePreference: getWorkspaceRuntimePreference(
              project.localWindowsRuntimePreference,
              path
            )
          },
          globalDefault
        ) !== undefined
    )
  })
}

/** Each local repo's folder plus its worktree folders, keyed by repo id. */
function localWorkspacePathsByRepo(store: WslRuntimeInUseStore): Map<string, string[]> {
  const pathsByRepo = new Map<string, string[]>()
  for (const repo of store.getRepos()) {
    if (getRepoExecutionHostId(repo) === LOCAL_EXECUTION_HOST_ID) {
      pathsByRepo.set(repo.id, [repo.path])
    }
  }
  for (const worktreeId of Object.keys(store.getAllWorktreeMeta())) {
    const parsed = splitWorktreeId(worktreeId)
    pathsByRepo.get(parsed?.repoId ?? '')?.push(parsed?.worktreePath ?? '')
  }
  return pathsByRepo
}
