import { describe, expect, it } from 'vitest'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../../shared/execution-host/execution-host'
import type { ProjectHostSetup } from '../../../../../../shared/project/project-types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { ProjectGroup } from '../../../../../../shared/project/groups/project-group-types'
import { getVisibleProjectGroupSubtreeKeys } from './use-project-group-subtree-collapse'

const PROJECT = 'github:acme/orca'

const group: ProjectGroup = {
  id: 'work',
  name: 'work',
  parentPath: null,
  parentGroupId: null,
  createdFrom: 'manual',
  tabOrder: 0,
  isCollapsed: false,
  color: null,
  createdAt: 1,
  updatedAt: 1
}
const clone = (id: string): Repo => ({
  id,
  path: `/${id}/orca`,
  displayName: 'orca',
  badgeColor: '#000',
  addedAt: 1,
  projectGroupId: 'work'
})
const setup = (repoId: string): ProjectHostSetup => ({
  id: repoId,
  projectId: PROJECT,
  hostId: LOCAL_EXECUTION_HOST_ID,
  repoId,
  path: `/${repoId}/orca`,
  displayName: repoId,
  setupMethod: 'legacy-repo',
  setupState: 'ready',
  createdAt: 1,
  updatedAt: 1
})

describe('project-group subtree collapse keys', () => {
  it('collapses the single merged header in repository mode', () => {
    const keys = getVisibleProjectGroupSubtreeKeys(
      {
        repos: [clone('clone-a'), clone('clone-b')],
        projectGroups: [group],
        projects: [
          {
            id: PROJECT,
            displayName: 'orca',
            badgeColor: '#000',
            sourceRepoIds: ['clone-a', 'clone-b'],
            createdAt: 1,
            updatedAt: 1
          }
        ],
        projectHostSetups: [setup('clone-a'), setup('clone-b')],
        settings: { projectGroupingMode: 'repository' },
        showWorkspaceHostSections: false,
        visibleWorkspaceHostIds: null,
        workspaceHostScope: 'all'
      },
      'work'
    )

    expect(keys).toEqual([`project:${PROJECT}`])
  })
})
