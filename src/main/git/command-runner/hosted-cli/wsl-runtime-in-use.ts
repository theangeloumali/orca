import { resolveLocalAccountRuntimeTarget } from '../../../../shared/agent-accounts/local-account-runtime'
import type { FolderWorkspace } from '../../../../shared/folder-workspaces/folder-workspace-types'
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
  getFolderWorkspaces: () => readonly Pick<
    FolderWorkspace,
    'folderPath' | 'projectId' | 'connectionId' | 'executionHostId'
  >[]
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
  const projects = store.getProjects()
  const runsInWsl = (project: AskProject, path: string | undefined): boolean =>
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
  const projectInUse = projects.some((project) => {
    const workspacePaths = project.sourceRepoIds.flatMap((id) => pathsByRepo.get(id) ?? [])
    // A project with no saved runtime follows its workspaces: one in a WSL share runs in that distro.
    return [undefined, ...workspacePaths].some((path) => runsInWsl(project, path))
  })
  return (
    projectInUse ||
    store
      .getFolderWorkspaces()
      .filter((folder) => getRepoExecutionHostId(folder) === LOCAL_EXECUTION_HOST_ID)
      .some((folder) => {
        const owner = projects.find(({ id }) => id === folder.projectId) ?? FOLDER_WITHOUT_PROJECT
        return runsInWsl(owner, folder.folderPath)
      })
  )
}

const FOLDER_WITHOUT_PROJECT: AskProject = {
  id: '',
  displayName: '',
  sourceRepoIds: [],
  localWindowsRuntimePreference: undefined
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
