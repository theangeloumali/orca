import { recordCollapsedGroupChanges } from '@/store/slices/ui/collapsed-group-toggle'
import {
  isProjectGroupHeaderKey,
  isProjectOrPinnedSectionGroupKey
} from '../../../../../../shared/sidebar-list/sections/group-keys'
import type { HostSectionRow } from '../../../../../../shared/sidebar-list/hosts/host-section-rows'
import { computeUnmountedSidebarRows } from './visible-worktrees'

export { areAllProjectsCollapsed } from '#shared/sidebar-list/sections/projects-collapsed'

function hidesNestedHeaders(key: string): boolean {
  return key.startsWith('host:') || isProjectGroupHeaderKey(key)
}

export function getRenderedProjectCollapseKeys(
  rows: readonly HostSectionRow[],
  visibleKeys?: readonly string[]
): string[] {
  const keys = new Set(visibleKeys)
  for (const row of rows) {
    if (row.type === 'host-header') {
      keys.add(row.key)
      continue
    }
    if (row.type !== 'header') {
      continue
    }
    const key = row.collapseKey ?? row.key
    if (isProjectOrPinnedSectionGroupKey(key)) {
      keys.add(key)
    }
  }
  return [...keys]
}

export function setAllProjectsCollapsed(
  collapsedGroups: ReadonlySet<string>,
  projectKeys: readonly string[],
  collapsed: boolean
): Set<string> {
  let keys = projectKeys
  // Reveal nested headers without lifting host or workspace filters.
  if (!collapsed && projectKeys.some(hidesNestedHeaders)) {
    const expanded = new Set([...collapsedGroups].filter((key) => !hidesNestedHeaders(key)))
    keys = getRenderedProjectCollapseKeys(computeUnmountedSidebarRows(expanded), projectKeys)
  }
  const next = new Set(collapsedGroups)
  for (const key of keys) {
    if (collapsed) {
      next.add(key)
    } else {
      next.delete(key)
    }
  }
  return recordCollapsedGroupChanges(collapsedGroups, next, keys)
}
