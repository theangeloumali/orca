import {
  getRepoExecutionHostId,
  parseExecutionHostId,
  type ExecutionHostId
} from '../../../../src/shared/execution-host/execution-host'
import { isRepoHidden } from '../../../../src/shared/project/catalog/hidden-projects'
import {
  getRepoRowIdentitiesKey,
  isIdleHintDismissed
} from '../../../../src/shared/project/catalog/idle-hint-dismissal'
import {
  getProjectLastActiveAt,
  IDLE_PROJECT_THRESHOLD_DAYS,
  isIdleProject
} from '../../../../src/shared/project/catalog/idle-projects'
import { getClientGroupingHintRows } from '../../../../src/shared/sidebar-list/project-groups/client-grouping-hints'
import {
  suggestClientGroups,
  type ClientSuggestion
} from '../../../../src/shared/sidebar-list/project-groups/client-suggestions'
import type { ProjectGroup } from '../../../../src/shared/project/groups/project-group-types'
import type { SectionRepo, Worktree } from '../../worktree/workspace-list/workspace-list-types'
import type { Translate } from '../../i18n/mobile-i18n'

export type IdleHint = { repos: SectionRepo[]; key: string }

export type ClientHint = {
  hostId: ExecutionHostId
  suggestions: ClientSuggestion<SectionRepo>[]
  projectCount: number
  key: string
}

export function idleHintTitle(t: Translate, count: number): string {
  return count === 1
    ? t('hostScreen.organize.idleTitle_one', '1 project idle for {{days}}+ days', {
        count,
        days: IDLE_PROJECT_THRESHOLD_DAYS
      })
    : t('hostScreen.organize.idleTitle_other', '{{count}} projects idle for {{days}}+ days', {
        count,
        days: IDLE_PROJECT_THRESHOLD_DAYS
      })
}

/** Listed projects untouched for the idle threshold; the phone has no desktop visit times, only activity. */
export function buildIdleHint(
  repos: readonly SectionRepo[],
  rows: readonly Worktree[] | null,
  now: number,
  dismissedKey: string | null
): IdleHint | null {
  if (!rows) {
    return null
  }
  const activityByRepo = new Map<string, Parameters<typeof getProjectLastActiveAt>[1][number][]>()
  for (const row of rows) {
    const activity = activityByRepo.get(row.repoId) ?? []
    activity.push({ lastActivityAt: row.lastActivityAt ?? 0, lastVisitedAt: undefined })
    activityByRepo.set(row.repoId, activity)
  }
  const idle = repos.filter(
    (repo) =>
      !isRepoHidden(repo) &&
      isDirectlyFileableHost(getRepoExecutionHostId(repo)) &&
      repo.addedAt !== undefined &&
      isIdleProject(getProjectLastActiveAt(repo.addedAt, activityByRepo.get(repo.id) ?? []), now)
  )
  const key = getRepoRowIdentitiesKey(idle)
  return idle.length === 0 || isIdleHintDismissed(key, dismissedKey) ? null : { repos: idle, key }
}

/** The first machine the phone can file projects on whose client suggestion is worth offering. */
export function buildClientHint(
  repos: readonly SectionRepo[],
  projectGroups: readonly ProjectGroup[],
  dismissedKey: string | null,
  canFileOn: (hostId: ExecutionHostId) => boolean
): ClientHint | null {
  const machines = suggestClientGroups({ repos, projectGroups }).filter(({ hostId }) =>
    canFileOn(hostId)
  )
  const rows = getClientGroupingHintRows(machines, dismissedKey)
  const machine = machines.find(({ hostId }) => rows.has(hostId))
  const row = machine ? rows.get(machine.hostId) : undefined
  return machine && row
    ? {
        hostId: machine.hostId,
        suggestions: machine.suggestions,
        projectCount: row.projectCount,
        key: row.suggestionsKey
      }
    : null
}

/** A machine whose groups the desktop files directly: this computer or one of its SSH targets. */
export function isDirectlyFileableHost(hostId: ExecutionHostId): boolean {
  return parseExecutionHostId(hostId)?.kind !== 'runtime'
}
