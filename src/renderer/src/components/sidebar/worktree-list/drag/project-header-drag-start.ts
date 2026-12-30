import {
  getRootProjectHeaderDragKeys,
  measureRootProjectHeaderDragRects
} from './root-project-header-drop'
import type { PointerEvent } from 'react'

import {
  getProjectHeaderDragBucketKey,
  measureProjectHeaderDragRects,
  type ProjectHeaderDragBucketKey
} from './project-header-drop'
import {
  isProjectHeaderDragHandleTarget,
  isRepoHeaderActionTarget,
  type ProjectHeaderDragSession
} from './project-header-drag-contract'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import {
  canonicalExecutionHostId,
  getRepoExecutionHostId
} from '#shared/execution-host/execution-host'
import { sharesProjectGroupCatalog } from '#shared/sidebar-list/project-groups/project-group-device-targets'

type ProjectHostFields = Pick<Repo, 'connectionId' | 'executionHostId'>

/** Whether a group in the project's own catalog exists to file it into; shared-id groups have no single owner. */
export function hasProjectGroupInCatalog(
  ownerHostIdByGroupId: ReadonlyMap<string, string | null>,
  project: ProjectHostFields
): boolean {
  const projectHostId = getRepoExecutionHostId(project)
  return [...ownerHostIdByGroupId.values()].some((ownerHostId) => {
    const owner = canonicalExecutionHostId(ownerHostId)
    return !!owner && sharesProjectGroupCatalog(owner, projectHostId)
  })
}

/** Whether a project header arms a drag: it needs a sibling to pass, or a group to be filed into. */
export function canDragProjectHeader(args: {
  headerDrag: {
    canReorderRepoHeaders: boolean
    projectGroupOwnerHostIdByGroupId: ReadonlyMap<string, string | null>
    sidebarRepoHeaderIdsByBucket: ReadonlyMap<ProjectHeaderDragBucketKey, readonly string[]>
  }
  project: ProjectHostFields | undefined
  bucketKey: ProjectHeaderDragBucketKey | undefined
  rootProjectHeaderCount: number | undefined
}): boolean {
  const { headerDrag, bucketKey, project } = args
  if (!headerDrag.canReorderRepoHeaders || !bucketKey || !project) {
    return false
  }
  const siblingCount =
    args.rootProjectHeaderCount ??
    headerDrag.sidebarRepoHeaderIdsByBucket.get(bucketKey)?.length ??
    0
  return (
    siblingCount > 1 ||
    hasProjectGroupInCatalog(headerDrag.projectGroupOwnerHostIdByGroupId, project)
  )
}

/** Whether a group header arms a drag: it can nest into another group, or has a sibling to pass. */
export function canDragProjectGroupHeader(args: {
  headerDrag: {
    canReorderProjectGroupHeaders: boolean
    canNestProjectGroupHeaders: boolean
    sidebarProjectGroupHeaderIdsByBucket: ReadonlyMap<string, readonly string[]>
  }
  groupId: string | undefined
  bucketKey: string | undefined
  rootProjectHeaderCount: number | undefined
}): boolean {
  const { headerDrag, bucketKey } = args
  if (!headerDrag.canReorderProjectGroupHeaders || !args.groupId || !bucketKey) {
    return false
  }
  const siblingCount =
    args.rootProjectHeaderCount ??
    headerDrag.sidebarProjectGroupHeaderIdsByBucket.get(bucketKey)?.length ??
    0
  return headerDrag.canNestProjectGroupHeaders || siblingCount > 1
}

export function createProjectHeaderDragSession(args: {
  event: PointerEvent<HTMLElement>
  repo: Repo
  registration: Repo
  canReorder: boolean
  sidebarRepoHeaderIdsByBucket: ReadonlyMap<ProjectHeaderDragBucketKey, readonly string[]>
  rootProjectHeaderKeys?: readonly string[]
  /** With a group in its catalog to file into, a project alone in its bucket still has somewhere to go. */
  projectGroupOwnerHostIdByGroupId: ReadonlyMap<string, string | null>
  getScrollContainer: () => HTMLElement | null
}): ProjectHeaderDragSession | null {
  if (args.event.button !== 0) {
    return null
  }
  if (!isProjectHeaderDragHandleTarget(args.event.target, args.event.currentTarget)) {
    return null
  }
  if (isRepoHeaderActionTarget(args.event.target, args.event.currentTarget)) {
    return null
  }
  const bucketKey = getProjectHeaderDragBucketKey(args.repo)
  const rootProjectHeaderHostId = args.rootProjectHeaderKeys?.some((key) => key.startsWith('host:'))
    ? args.event.currentTarget.dataset.rootProjectHeaderHost
    : undefined
  const rootProjectHeaderKeys = getRootProjectHeaderDragKeys(
    args.rootProjectHeaderKeys,
    `repo:${args.repo.id}`,
    rootProjectHeaderHostId
  )
  const sidebarRepoHeaderIds =
    rootProjectHeaderKeys ?? args.sidebarRepoHeaderIdsByBucket.get(bucketKey) ?? []
  // A project with nowhere to go keeps its collapse click.
  if (
    (!args.canReorder ||
      (sidebarRepoHeaderIds.length <= 1 &&
        !hasProjectGroupInCatalog(args.projectGroupOwnerHostIdByGroupId, args.registration))) &&
    !window.api?.ownership?.dropTarget
  ) {
    return null
  }
  const container = args.getScrollContainer()
  if (!container) {
    return null
  }
  const handleEl = args.event.currentTarget
  // Delay pointer capture until promotion so ordinary clicks can still toggle collapse.
  return {
    repo: args.repo,
    registration: args.registration,
    bucketKey,
    sidebarRepoHeaderIds,
    pointerId: args.event.pointerId,
    pointerType: args.event.pointerType,
    aliasedPointerId: null,
    ignoredPenPointerIds: new Set(),
    rootProjectHeaderKeys,
    rootProjectHeaderHostId,
    headerRects: rootProjectHeaderKeys
      ? measureRootProjectHeaderDragRects(
          container,
          rootProjectHeaderKeys,
          rootProjectHeaderHostId
        ).map((rect) => ({
          ...rect,
          repoId: rect.key
        }))
      : measureProjectHeaderDragRects(container, bucketKey),
    nestRects: [],
    handleEl,
    startX: args.event.clientX,
    startY: args.event.clientY,
    latestPoint: args.event.nativeEvent,
    promoted: false
  }
}
