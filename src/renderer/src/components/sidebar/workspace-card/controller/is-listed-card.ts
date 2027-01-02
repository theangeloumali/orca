import type { WorktreeCardController } from './use-worktree-card-controller'

export function isListedCard(
  card: Pick<
    WorktreeCardController,
    'affiliateListMode' | 'compactLine' | 'windowMarkerLabel' | 'windowMarkerOwnerKey'
  >
): boolean {
  return (
    !card.affiliateListMode &&
    !card.compactLine &&
    !card.windowMarkerOwnerKey &&
    !card.windowMarkerLabel
  )
}
