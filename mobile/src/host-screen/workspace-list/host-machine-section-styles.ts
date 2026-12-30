import { spacing } from '../../theme/mobile-theme'
import { themedStyleSheet } from '../../theme/themed-styles'
import { WORKTREE_ROW_LAYOUT } from '../../worktree/row-presentation/worktree-list-row-layout'

// The fork's machine headers keep the section styles upstream dropped for its SectionHeader.
export const hostMachineSectionStylesSheet = themedStyleSheet((colors) => ({
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: WORKTREE_ROW_LAYOUT.indicatorInset,
    paddingRight: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: 6
  },
  sectionChevron: {
    width: WORKTREE_ROW_LAYOUT.indicatorWidth,
    alignItems: 'center',
    marginRight: spacing.sm
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
    flexShrink: 1
  },
  sectionCount: {
    fontSize: 13,
    color: colors.textMuted,
    marginLeft: 6
  },
  // Muted and plain, like the header's count: a fact about the section, not an action.
  sectionPendingSpinner: {
    marginLeft: spacing.sm
  }
}))
