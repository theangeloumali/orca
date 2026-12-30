import { useMemo } from 'react'
import { getProjectGroupingSettings } from '../../../../../shared/project/grouping/project-grouping-settings'
import { buildSidebarHostOptions } from '@/components/sidebar/worktree-list/controls/sidebar-host-options'
import {
  buildPaletteFilterModel,
  buildPaletteSettingsFilterIndex
} from '@/components/cmd-j/palette-filter-options'
import { countPaletteMachines } from '@/components/cmd-j/palette-machine-count'
import {
  buildPaletteFilterPredicate,
  buildPaletteSettingsFilterPredicate,
  expandPaletteFilterHostIds,
  isPaletteFilterActive
} from '@/components/cmd-j/palette-filter'
import { getRepoHostIdentity } from '../../../../../shared/repository/repo-host-identity'
import { getPaletteWorktreeExecutionHostId } from '@/lib/workspace/search/palette-repo-resolution'
import { getHostDisplayLabelOverrides } from '../../../../../shared/execution-host/host-setting-overrides'
import {
  getRepoExecutionHostId,
  getSettingsFocusedExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import type { WorktreeJumpPaletteLocalState } from '../state/use-worktree-jump-palette-local-state'
import type { WorktreeJumpPaletteStoreState } from '../state/use-worktree-jump-palette-store-state'

type WorktreeJumpPaletteFilterInput = Pick<
  WorktreeJumpPaletteStoreState,
  | 'repos'
  | 'settings'
  | 'sshTargetLabels'
  | 'sshConnectionStates'
  | 'runtimeEnvironments'
  | 'runtimeStatusByEnvironmentId'
  | 'workspaces'
  | 'projects'
  | 'projectHostSetups'
  | 'projectGroups'
  | 'showMachineSections'
> &
  Pick<WorktreeJumpPaletteLocalState, 'filterSelection'>

export function useWorktreeJumpPaletteFilter({
  repos,
  settings,
  sshTargetLabels,
  sshConnectionStates,
  runtimeEnvironments,
  runtimeStatusByEnvironmentId,
  workspaces,
  projects,
  projectHostSetups,
  projectGroups,
  showMachineSections,
  filterSelection: filter
}: WorktreeJumpPaletteFilterInput) {
  const repoMap = useMemo(() => new Map(repos.map((repo) => [repo.id, repo])), [repos])
  const repoByHostIdentity = useMemo(
    () => new Map(repos.map((repo) => [getRepoHostIdentity(repo), repo])),
    [repos]
  )
  const hostLabelOverrides = useMemo(() => getHostDisplayLabelOverrides(settings), [settings])
  const hostOptions = useMemo(
    () =>
      buildSidebarHostOptions({
        repos: [
          ...repos,
          ...workspaces.map((workspace) => ({
            executionHostId: getPaletteWorktreeExecutionHostId(workspace)
          }))
        ],
        sshTargetLabels,
        sshConnectionStates,
        settings,
        runtimeEnvironments,
        runtimeStatusByEnvironmentId,
        hostLabelOverrides
      }),
    [
      repos,
      workspaces,
      sshTargetLabels,
      sshConnectionStates,
      settings,
      runtimeEnvironments,
      runtimeStatusByEnvironmentId,
      hostLabelOverrides
    ]
  )
  const canCreateWorktree = repos.length > 0
  const defaultHostId = useMemo(() => getSettingsFocusedExecutionHostId(settings), [settings])
  const groupingSettings = getProjectGroupingSettings(settings)
  const filterModel = useMemo(
    () =>
      buildPaletteFilterModel({
        repos,
        worktrees: workspaces,
        hostOptions,
        projects,
        projectHostSetups,
        showMachineSections,
        projectGroups,
        groupingSettings,
        defaultHostId
      }),
    [
      workspaces,
      defaultHostId,
      hostOptions,
      projectHostSetups,
      projectGroups,
      groupingSettings,
      projects,
      repos,
      showMachineSections
    ]
  )
  const filterActive = isPaletteFilterActive(filter)
  const hostFilterActive = filter.hostIds.length > 0
  const filterPredicate = useMemo(
    () => buildPaletteFilterPredicate(filter, filterModel),
    [filter, filterModel]
  )
  const hostBadgeContext = useMemo(() => {
    const projectHostIds = [
      ...repos.map(getRepoExecutionHostId),
      ...workspaces.flatMap((workspace) => getPaletteWorktreeExecutionHostId(workspace) ?? [])
    ]
    const machineCount = countPaletteMachines(hostOptions, projectHostIds)
    return { hostOptions, hostFilterActive, machineCount }
  }, [hostFilterActive, hostOptions, repos, workspaces])
  const settingsFilterIndex = useMemo(
    () => buildPaletteSettingsFilterIndex({ repos, projectHostSetups, defaultHostId }),
    [defaultHostId, projectHostSetups, repos]
  )
  // Why a joined key: host options rebuild on every workspace activity stamp, which must not
  // re-filter and re-rank Settings. Host ids hold no line breaks.
  const settingsHostIdsKey = expandPaletteFilterHostIds(
    filter.hostIds,
    filterModel.equivalentHostIdsById
  ).join('\n')
  const matchesProjectSettingsRepoId = useMemo(
    () =>
      buildPaletteSettingsFilterPredicate(
        {
          hostIds: settingsHostIdsKey ? settingsHostIdsKey.split('\n') : [],
          repoIds: filter.repoIds
        },
        settingsFilterIndex
      ),
    [filter.repoIds, settingsFilterIndex, settingsHostIdsKey]
  )

  return {
    repoMap,
    repoByHostIdentity,
    hostOptions,
    canCreateWorktree,
    defaultHostId,
    filterModel,
    filter,
    filterActive,
    hostBadgeContext,
    filterPredicate,
    matchesProjectSettingsRepoId
  }
}

export type WorktreeJumpPaletteFilter = ReturnType<typeof useWorktreeJumpPaletteFilter>
