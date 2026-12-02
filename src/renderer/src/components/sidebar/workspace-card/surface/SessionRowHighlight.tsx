import React from 'react'
import { getSessionHighlight } from '../../../../../../shared/worktree/row-display/session-highlight'
import type { WorktreeStatus } from '../../../../../../shared/worktree/row-display/worktree-status-rollup'

/** Hidden, so the row lights from its own status whichever glyph (or bell) the lane draws. */
export function SessionRowHighlight({
  status
}: {
  status: WorktreeStatus | null
}): React.JSX.Element {
  return <span hidden data-session-highlight={getSessionHighlight(status)} />
}
