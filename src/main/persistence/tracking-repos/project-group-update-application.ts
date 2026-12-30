import type { PersistedState } from '#shared/orca-profiles/persisted-state-types'
import type { ProjectGroup, ProjectGroupUpdate } from '#shared/project/groups/project-group-types'
import { normalizeProjectGroupName } from '#shared/project/groups/project-groups'
import { getNextRootProjectOrder } from '#shared/sidebar-list/sections/root-project-order'
import {
  applyHookSettingsChange,
  hasHookSettingsChange
} from '#shared/workspace-setup/repo-hook-settings-defaults'

function applyGroupParent(
  state: PersistedState,
  group: ProjectGroup,
  parentGroupId: string | null
): void {
  const wasNested = group.parentGroupId !== null
  group.parentGroupId = parentGroupId
  if (parentGroupId !== null) {
    // Only top-level groups take part in root project order.
    delete group.rootProjectOrder
  } else if (wasNested) {
    // Same rule as createProjectGroup: only rejoin root order once manual root ordering is in use.
    const nextRootOrder = getNextRootProjectOrder(state.repos, state.projectGroups ?? [])
    if (nextRootOrder !== undefined) {
      group.rootProjectOrder = nextRootOrder
    }
  }
}

/** Mutates `group` in place; the caller validates parents and schedules the save. */
export function applyProjectGroupUpdate(
  state: PersistedState,
  group: ProjectGroup,
  updates: ProjectGroupUpdate
): void {
  if (updates.parentGroupId !== undefined) {
    applyGroupParent(state, group, updates.parentGroupId)
  }
  if (updates.name !== undefined) {
    group.name = normalizeProjectGroupName(updates.name, group.name)
  }
  if (updates.isCollapsed !== undefined) {
    group.isCollapsed = updates.isCollapsed
  }
  if (updates.tabOrder !== undefined && Number.isFinite(updates.tabOrder)) {
    group.tabOrder = updates.tabOrder
  }
  if (updates.rootProjectOrder === null) {
    delete group.rootProjectOrder
  } else if (
    updates.rootProjectOrder !== undefined &&
    Number.isFinite(updates.rootProjectOrder) &&
    // A group nested by this same update leaves root order; a stale rank must not follow it.
    typeof updates.parentGroupId !== 'string'
  ) {
    group.rootProjectOrder = updates.rootProjectOrder
  }
  if (updates.color !== undefined) {
    group.color = typeof updates.color === 'string' ? updates.color : null
  }
  if (updates.hookSettings !== undefined) {
    group.hookSettings = updates.hookSettings
  }
  if (!hasHookSettingsChange(group.hookSettings, updates)) {
    group.hookSettings = applyHookSettingsChange(group.hookSettings, updates)
  }
  group.updatedAt = Date.now()
}
