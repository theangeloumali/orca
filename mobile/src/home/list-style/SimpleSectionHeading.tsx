import { ChevronDown, ChevronUp } from 'lucide-react-native'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { ColorDot } from '../../components/feedback/ColorDot'
import { SectionHeader } from '../../components/list/ListGroup'
import { HostPendingCreationRow } from '../../host-screen/workspace-list/host-pending-creation-row'
import { HostProjectActivityBadges } from '../../host-screen/workspace-list/host-project-activity-badges'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { ProjectActivity } from '../../worktree/project-sections/project-activity'
import type { GroupFold } from '../../worktree/project-sections/project-group-fold'
import { projectGroupHeaderIndent } from '../../worktree/project-sections/project-group-indent'
import type { Section } from '../../worktree/workspace-list/workspace-list-types'
import { LIST_LEADING_SLOT } from '../../components/list/ListRow'
import { spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'

type HeadingExtras = {
  groupFold?: GroupFold
  projectActivity?: ProjectActivity
  onToggleSubtree?: (keys: readonly string[]) => void
}

function useGroupFoldSummary(fold: GroupFold | undefined): string | undefined {
  const t = useMobileTranslation()
  if (!fold) {
    return undefined
  }
  const projects =
    fold.projects === 1
      ? t('hostScreen.groupFold.projects_one', '{{count}} project', { count: 1 })
      : t('hostScreen.groupFold.projects_other', '{{count}} projects', { count: fold.projects })
  if (fold.needsYou === 0) {
    return projects
  }
  const needsYou =
    fold.needsYou === 1
      ? t('hostScreen.groupFold.needsYou_one', '{{count}} needs you', { count: 1 })
      : t('hostScreen.groupFold.needsYou_other', '{{count}} need you', { count: fold.needsYou })
  return `${projects} · ${needsYou}`
}

/** A project's heading: its name large enough to find, and a chevron at the end that folds it. */
export function SimpleSectionHeading(
  props: {
    title: string
    collapsed: boolean
    first?: boolean
    indent?: number
    /** A fold the desktop hasn't answered yet spins in place of nothing. */
    pending?: boolean
    onToggle?: () => void
  } & HeadingExtras
) {
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const { groupFold, projectActivity, onToggleSubtree } = props
  const foldSummary = useGroupFoldSummary(props.collapsed ? groupFold : undefined)
  const subtreeKeys = groupFold?.subtreeKeys
  const toggleSubtree =
    props.onToggle && subtreeKeys?.length && onToggleSubtree
      ? () => onToggleSubtree(subtreeKeys)
      : undefined
  return (
    <View style={props.indent ? { paddingLeft: props.indent } : undefined}>
      <SectionHeader
        title={props.title}
        count={foldSummary}
        accessibilityLabel={foldSummary ? `${props.title}, ${foldSummary}` : undefined}
        accessibilityHint={
          toggleSubtree
            ? t('hostScreen.groupFold.hint', 'Long press to fold or unfold everything inside.')
            : undefined
        }
        variant="prominent"
        first={props.first}
        trailing={
          <>
            {foldSummary && groupFold?.needsYou ? <ColorDot color={colors.statusAmber} /> : null}
            <HostProjectActivityBadges
              working={projectActivity?.working ?? 0}
              needsYou={projectActivity?.needsYou ?? 0}
            />
            {props.pending ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
          </>
        }
        expanded={props.onToggle ? !props.collapsed : undefined}
        onToggle={props.onToggle}
        onLongPress={toggleSubtree}
      />
    </View>
  )
}

/** The row that ends a project with older workspaces folded away, drawn on the rows' own lanes. */
export function SimpleMoreRow(props: { label: string; open: boolean; onPress: () => void }) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const Chevron = props.open ? ChevronUp : ChevronDown
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: props.open }}
      onPress={props.onPress}
      style={({ pressed }) => [styles.more, pressed && styles.pressed]}
    >
      <View style={styles.lane}>
        <Chevron size={16} color={colors.textMuted} />
      </View>
      <Text style={styles.moreText}>{props.label}</Text>
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
    paddingHorizontal: spacing.lg
  },
  pressed: { backgroundColor: colors.translucentFill },
  lane: { width: LIST_LEADING_SLOT, alignItems: 'center', justifyContent: 'center' },
  moreText: { ...type.rowSubtitle, color: colors.textSecondary }
}))

/** A section's Simple heading and any workspaces still being created under it. */
export function SimpleSectionBlock(
  props: {
    section: Section
    first: boolean
    collapsed: boolean
    pending?: boolean
    onToggle?: () => void
  } & HeadingExtras
) {
  const { section } = props
  return (
    <>
      {section.title ? (
        <SimpleSectionHeading
          title={projectName(section)}
          first={props.first}
          collapsed={props.collapsed}
          pending={props.pending}
          indent={projectGroupHeaderIndent(section.projectGroupDepth)}
          onToggle={props.onToggle}
          groupFold={props.groupFold}
          projectActivity={props.projectActivity}
          onToggleSubtree={props.onToggleSubtree}
        />
      ) : null}
      {section.pendingCreations?.map((creation) => (
        <HostPendingCreationRow key={creation.key} creation={creation} />
      ))}
    </>
  )
}

// The desktop tells same-named projects apart by path ("kelvin/Developer/opensource/orca"); the phone shows the name.
function projectName(section: Section): string {
  const name = section.repo?.displayName
  return name && section.title.endsWith(`/${name}`) ? name : section.title
}
