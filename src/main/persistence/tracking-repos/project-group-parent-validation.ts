import type { ProjectGroup } from '../../../shared/project/groups/project-group-types'

/** With every move applied, each new parent must exist, share the group's machine and not sit inside its own child. */
export function assertValidProjectGroupParents(
  groups: readonly ProjectGroup[],
  moves: readonly {
    groupId: string | null
    parentGroupId: string | null
    connectionId?: string | null
  }[]
): void {
  const parentById = new Map(groups.map((entry) => [entry.id, entry.parentGroupId]))
  const connectionById = new Map(groups.map((entry) => [entry.id, entry.connectionId ?? null]))
  for (const move of moves) {
    if (move.groupId !== null) {
      parentById.set(move.groupId, move.parentGroupId)
    }
  }
  for (const { groupId, parentGroupId, connectionId } of moves) {
    if (parentGroupId !== null && !parentById.has(parentGroupId)) {
      throw new Error('invalid_project_group_parent')
    }
    const ownConnection = groupId === null ? (connectionId ?? null) : connectionById.get(groupId)
    if (parentGroupId !== null && connectionById.get(parentGroupId) !== (ownConnection ?? null)) {
      throw new Error('invalid_project_group_parent')
    }
    // Walk up from the new parent; meeting the moved group means a cycle. Orphan links end the walk.
    let cursor = parentGroupId
    for (let steps = 0; cursor !== null && parentById.has(cursor); steps += 1) {
      if (cursor === groupId || steps > parentById.size) {
        throw new Error('invalid_project_group_parent')
      }
      cursor = parentById.get(cursor) ?? null
    }
  }
}
