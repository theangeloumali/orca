import { memo } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { Pin } from 'lucide-react-native'
import { SectionHeader } from '../../components/list/ListGroup'
import { ColorDot } from '../../components/feedback/ColorDot'
import { MobileRepoIcon } from '../../components/icons/MobileRepoIcon'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import type { Section } from '../../worktree/workspace-list/workspace-list-types'
import type { RepoLook } from '../catalog/host-repo-looks'
import { HostPendingCreationRow } from './host-pending-creation-row'
import { HostProjectActivityBadges } from './host-project-activity-badges'
import { projectGroupHeaderIndent } from '../../worktree/project-sections/project-group-indent'

// Takes the header's own fields, not the section, so a poll that rebuilds sections skips unchanged headers.
export const HostSectionHeader = memo(function HostSectionHeader(props: {
  title: string
  icon: Section['icon']
  isProjectGroup: boolean | undefined
  projectGroupDepth: number | undefined
  pendingCreations: Section['pendingCreations']
  collapseKey: string
  collapsed: boolean
  count: number
  pending: boolean
  groupByRepo: boolean
  repoLook: RepoLook | null | undefined
  onToggle: (collapseKey: string) => void
  /** A group's folded summary; shown in place of the count while folded. */
  foldProjects?: number
  foldNeedsYou?: number
  /** The keys beneath a group; a long press folds or unfolds them all. */
  subtreeKeys?: readonly string[]
  onToggleSubtree?: (keys: readonly string[]) => void
  /** A project's live agents. */
  activityWorking?: number
  activityNeedsYou?: number
}) {
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const { subtreeKeys, onToggleSubtree, foldProjects, foldNeedsYou } = props
  let foldSummary: { text: string; needsYou: boolean } | null = null
  if (props.collapsed && foldProjects !== undefined) {
    const projects =
      foldProjects === 1
        ? t('hostScreen.groupFold.projects_one', '{{count}} project', { count: 1 })
        : t('hostScreen.groupFold.projects_other', '{{count}} projects', { count: foldProjects })
    let needsYou: string | null = null
    if (foldNeedsYou === 1) {
      needsYou = t('hostScreen.groupFold.needsYou_one', '{{count}} needs you', { count: 1 })
    } else if (foldNeedsYou) {
      needsYou = t('hostScreen.groupFold.needsYou_other', '{{count}} need you', {
        count: foldNeedsYou
      })
    }
    foldSummary = {
      text: needsYou ? `${projects} · ${needsYou}` : projects,
      needsYou: needsYou !== null
    }
  }
  const pendingCreations = props.pendingCreations?.map((creation) => (
    <HostPendingCreationRow key={creation.key} creation={creation} />
  ))
  if (!props.title) {
    return pendingCreations ? <>{pendingCreations}</> : null
  }
  // A repo's own icon is the section's only repo colour once its rows hide the repo; a project
  // group (a folder of repos) has none.
  const icon =
    props.icon === 'pin' ? (
      <Pin size={12} color={colors.textMuted} />
    ) : props.groupByRepo && !props.isProjectGroup ? (
      <MobileRepoIcon
        repoIcon={props.repoLook?.icon ?? null}
        size={14}
        color={props.repoLook?.color ?? colors.textSecondary}
      />
    ) : undefined
  const indent = projectGroupHeaderIndent(props.projectGroupDepth)
  const countLabel = foldSummary?.text ?? props.count
  return (
    <>
      <View style={indent > 0 ? { paddingLeft: indent } : undefined}>
        <SectionHeader
          title={props.title}
          count={countLabel}
          accessibilityLabel={`${props.title}, ${countLabel}`}
          accessibilityHint={
            subtreeKeys?.length
              ? t('hostScreen.groupFold.hint', 'Long press to fold or unfold everything inside.')
              : undefined
          }
          icon={icon}
          trailing={
            <>
              {/* Amber marks it; the summary words keep the count color so they stay AA-legible. */}
              {foldSummary?.needsYou ? <ColorDot color={colors.statusAmber} /> : null}
              <HostProjectActivityBadges
                working={props.activityWorking ?? 0}
                needsYou={props.activityNeedsYou ?? 0}
              />
              {props.pending ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
            </>
          }
          expanded={!props.collapsed}
          onToggle={() => props.onToggle(props.collapseKey)}
          onLongPress={
            subtreeKeys?.length && onToggleSubtree ? () => onToggleSubtree(subtreeKeys) : undefined
          }
        />
      </View>
      {pendingCreations}
    </>
  )
})
