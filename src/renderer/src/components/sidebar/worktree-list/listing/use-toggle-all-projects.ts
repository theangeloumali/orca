import { useRef } from 'react'
import { useAppStore } from '@/store'
import { useLatestHandler } from '@/lib/use-latest-handler'
import { cancelPendingProjectsReveal } from '../navigation/pending-reveal-inputs'
import { areAllProjectsCollapsed, setAllProjectsCollapsed } from './project-collapse-all'

// The button, shortcut and Alt-click share this handler, so each records the viewport's section-toggle anchor.
export function useToggleAllProjects(
  projectCollapseKeys: readonly string[],
  effectiveCollapsedGroups: ReadonlySet<string>,
  scopedFolds: {
    readonly collapsedGroups: ReadonlySet<string>
    readonly setCollapsedGroups: (collapsedGroups: Set<string>) => void
  }
) {
  const allProjectsCollapsed = areAllProjectsCollapsed(
    projectCollapseKeys,
    effectiveCollapsedGroups
  )
  const recordSectionToggleScrollAnchorRef = useRef<() => void>(null)
  const handleToggleAllProjects = useLatestHandler(() => {
    void useAppStore.getState().recordFeatureInteraction('projects-collapse-all')
    recordSectionToggleScrollAnchorRef.current?.()
    // Direction follows what is displayed, which may differ from stored state while a picker forces sections open.
    const collapse = !allProjectsCollapsed
    if (collapse) {
      cancelPendingProjectsReveal()
    }
    scopedFolds.setCollapsedGroups(
      setAllProjectsCollapsed(scopedFolds.collapsedGroups, projectCollapseKeys, collapse)
    )
  })
  return { allProjectsCollapsed, handleToggleAllProjects, recordSectionToggleScrollAnchorRef }
}
