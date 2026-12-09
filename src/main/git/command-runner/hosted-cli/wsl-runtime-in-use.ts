import { resolveLocalAccountRuntimeTarget } from '../../../../shared/agent-accounts/local-account-runtime'
import type { FolderWorkspace } from '../../../../shared/folder-workspaces/folder-workspace-types'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../shared/execution-host/execution-host'
import { normalizeGlobalWindowsRuntimeDefault } from '../../../../shared/execution-host/project-runtime-preference'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { splitWorktreeId } from '../../../../shared/worktree/id'
import type { AskProject, AskRepo } from '../../../../shared/wsl-move/wsl-drive-runtime-ask'
import {
  localWorkspacePaths,
  projectRunsInWsl
} from '../../../../shared/wsl-move/wsl-drive-runtime-global-switch'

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
  const projects = store.getProjects()
  const reposById = new Map(store.getRepos().map((repo) => [repo.id, repo]))
  const worktreePathsByRepo = worktreePathsByRepoId(store.getAllWorktreeMeta())
  const projectInUse = projects.some((project) =>
    projectRunsInWsl(
      project,
      localWorkspacePaths(project, reposById, worktreePathsByRepo),
      globalDefault
    )
  )
  if (projectInUse) {
    return true
  }
  const projectsById = new Map(projects.map((project) => [project.id, project]))
  return store
    .getFolderWorkspaces()
    .filter((folder) => getRepoExecutionHostId(folder) === LOCAL_EXECUTION_HOST_ID)
    .some((folder) => {
      const owner =
        (folder.projectId && projectsById.get(folder.projectId)) || FOLDER_WITHOUT_PROJECT
      return projectRunsInWsl(owner, [folder.folderPath], globalDefault)
    })
}

const FOLDER_WITHOUT_PROJECT: AskProject = {
  id: '',
  displayName: '',
  sourceRepoIds: [],
  localWindowsRuntimePreference: undefined
}

function worktreePathsByRepoId(
  worktreeMeta: Readonly<Record<string, unknown>>
): Record<string, string[]> {
  const pathsByRepo: Record<string, string[]> = {}
  for (const worktreeId of Object.keys(worktreeMeta)) {
    const parsed = splitWorktreeId(worktreeId)
    if (parsed) {
      ;(pathsByRepo[parsed.repoId] ??= []).push(parsed.worktreePath)
    }
  }
  return pathsByRepo
}
