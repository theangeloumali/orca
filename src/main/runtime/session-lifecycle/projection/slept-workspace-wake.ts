// Which slept panes a workspace wake resumes, and whether main or the window resumes each one.
import {
  isResumableTuiAgent,
  isSavedAgentOrigin,
  normalizeAgentProviderSession,
  type SleepingAgentSessionRecord
} from '../../../../shared/agent-session/lifecycle/agent-session-resume'
import { AGENT_STATUS_HYDRATE_MAX_AGE_MS } from '../../../../shared/agent-status/contracts/agent-status-freshness'
import type { WorkspaceSessionPartitionId } from '../../../../shared/workspace-session/teammate-homes-session-partition'
import { ORCA_LAYOUT_OWNER_IS_MAIN } from '../../../../shared/workspace-layout/layout-owner-switch'
import { parsePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { isWorkspaceSleepRecord } from '../../../../shared/workspace/lifecycle/workspace-sleep'
import { worktreeIdsEqual } from '../../../../shared/worktree/id'
import type { AgentResumeWindow } from '../../agent-resume/agent-resume-window'
import { mainOwnsTabLayout } from '../../terminal/launch/main-owned-tab-layout'
import type { RestoredPane } from '../../terminal/recovery/restored-pane-start'
import { isUnclaimedRunningSleepRecord } from './sleep-record-pane-claim'
import { storedPaneBindingIn, storedPaneResumeRecordIn } from './stored-pane-binding'
import type { WorkspaceSessionState } from '../../../../shared/workspace-session/workspace-session-state-types'

type SleptPaneLayout = {
  hostIdsForTab: (worktreeId: string, tabId: string) => WorkspaceSessionPartitionId[]
  /** The pane's stored terminal; null once main's layout no longer holds the pane. */
  binding: (pane: RestoredPane) => string | null | undefined
}

/** Main resumes a slept pane its layout owns and still holds. A record whose tab is gone stays
 *  the window's, which reopens it in a fresh tab. */
export function mainHoldsSleptPane(
  layout: SleptPaneLayout,
  worktreeId: string,
  paneKey: string
): boolean {
  if (!ORCA_LAYOUT_OWNER_IS_MAIN) {
    return false
  }
  const pane = parsePaneKey(paneKey)
  return (
    !!pane &&
    mainOwnsTabLayout(layout.hostIdsForTab(worktreeId, pane.tabId)) &&
    layout.binding({ worktreeId, tabId: pane.tabId, leafId: pane.leafId }) !== null
  )
}

/** A workspace sleep's running agents; where main holds the pane, also what the window resumed
 *  before (hibernated and quit agents), but never a tab-open-only pane (#11598). */
export function workspaceWakePanes(
  records: Readonly<Record<string, SleepingAgentSessionRecord>> | undefined,
  worktreeId: string,
  mainHolds: (paneKey: string) => boolean
): RestoredPane[] {
  return Object.values(records ?? {}).flatMap((record) => {
    const pane = parsePaneKey(record.paneKey)
    const woken =
      worktreeIdsEqual(record.worktreeId, worktreeId) &&
      (isUnclaimedRunningSleepRecord(record) ||
        (ORCA_LAYOUT_OWNER_IS_MAIN &&
          !isWorkspaceSleepRecord(record) &&
          record.restoreOnTabOpenOnly !== true &&
          mainHolds(record.paneKey)))
    return pane && woken ? [{ worktreeId, tabId: pane.tabId, leafId: pane.leafId }] : []
  })
}

/** Agent panes a reboot resumes at most; the rest resume on view. */
export const REBOOT_RESUME_PANE_CAP = 20

export type RebootResumePane = { pane: RestoredPane; paneKey: string; heldByMain: boolean }

/**
 * Local live/quit agents a resume window's restart cut off, across every workspace: working first, then
 * newest, capped. A record written before the window began belongs to an earlier boot, one written since it
 * ended is the resume itself.
 */
export function rebootResumePanes(
  records: Readonly<Record<string, SleepingAgentSessionRecord>> | undefined,
  mainHolds: (paneKey: string, worktreeId: string) => boolean,
  now: number,
  cutOffWindow: Pick<AgentResumeWindow, 'startedAtMs' | 'endedAtMs'>
): RebootResumePane[] {
  const candidates = Object.values(records ?? {})
    .filter(
      (record) =>
        isSavedAgentOrigin(record.origin) &&
        record.updatedAt >= cutOffWindow.startedAtMs &&
        record.updatedAt < cutOffWindow.endedAtMs &&
        isResumableTuiAgent(record.agent) &&
        now - record.updatedAt <= AGENT_STATUS_HYDRATE_MAX_AGE_MS &&
        !record.connectionId &&
        record.restoreOnTabOpenOnly !== true &&
        record.importedFromProd !== true &&
        normalizeAgentProviderSession(record.providerSession) !== null
    )
    .sort(
      (a, b) =>
        Number(b.state === 'working') - Number(a.state === 'working') || b.updatedAt - a.updatedAt
    )

  // The cap counts only panes that will resume, so a record dropped here never takes a slot.
  const panes: RebootResumePane[] = []
  for (const record of candidates) {
    const parsed = parsePaneKey(record.paneKey)
    if (!parsed) {
      continue
    }
    panes.push({
      pane: { worktreeId: record.worktreeId, tabId: parsed.tabId, leafId: parsed.leafId },
      paneKey: record.paneKey,
      heldByMain: mainHolds(record.paneKey, record.worktreeId)
    })
    if (panes.length === REBOOT_RESUME_PANE_CAP) {
      break
    }
  }
  return panes
}

/** Slept by main's record, its terminal stopped: it awaits a wake whatever a window still lists. */
export function sleptPaneAwaitsWake(
  session: WorkspaceSessionState | false | null | undefined,
  pane: RestoredPane,
  terminals: ReadonlyMap<string, { connected: boolean }>
): boolean {
  if (!ORCA_LAYOUT_OWNER_IS_MAIN || !session) {
    return false
  }
  const bound = storedPaneBindingIn(session, pane)
  return storedPaneResumeRecordIn(session, pane) && !(bound && terminals.get(bound)?.connected)
}
