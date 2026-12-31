import type { ProjectGroupTints } from '../project/groups/project-group-appearance'
import type { MatchedSidebar } from './settings-match/matched-sidebar'

/** Settings only the fork adds, kept apart so upstream syncs of GlobalSettings stay clean. */
export type GlobalSettingsForkFields = {
  /** Per-computer sidebar background strength by group id; group colors sync on the group. */
  projectGroupTints?: ProjectGroupTints
  settingsMatchSource?: string | null
  settingsMatchSeen?: { source: string; sidebar: MatchedSidebar }
}
