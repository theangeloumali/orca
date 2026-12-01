import type { AgentListStatus } from '../../../../shared/agent-status/presentation/agent-list-status'
import type { WorktreeStatus } from '../../../../shared/worktree/row-display/worktree-status-rollup'

export type AgentIconState =
  | 'permission'
  | 'question'
  | 'review'
  | 'failed'
  | 'working'
  | 'thinking'
  | 'idle'
  | 'paused'

export type AgentIconMotion = 'trace' | 'flip' | 'halo' | 'none'

/** Needs-you discs carry a glyph on a filled circle; the rest are bare line icons. */
export const AGENT_ICON_DISC_STATES: ReadonlySet<AgentIconState> = new Set([
  'permission',
  'question',
  'review',
  'failed'
])

export const AGENT_ICON_MOTION: Record<AgentIconState, AgentIconMotion> = {
  permission: 'halo',
  question: 'halo',
  review: 'halo',
  failed: 'halo',
  working: 'trace',
  thinking: 'flip',
  idle: 'none',
  paused: 'none'
}

// Orca never reports Thinking apart from Working, so no status maps to it; the icon ships for when it does.
const WORKTREE_STATUS_ICON: Record<WorktreeStatus, AgentIconState> = {
  working: 'working',
  monitoring: 'working',
  permission: 'permission',
  failed: 'failed',
  interrupted: 'paused',
  unconfirmed: 'question',
  done: 'review',
  active: 'idle',
  inactive: 'idle'
}

// State table shared with zkidz-claude-team mods/zk-fleet/src/agent-states.ts and scripts/fleet/agents.sh.
// Orca's list status carries no tool name: waiting is a bare Question, permission is the tool prompt (a question
// tool behind it cannot be told apart). Done is Idle only when the caller says it was read; unknown → Review.
const LIST_STATUS_ICON: Record<AgentListStatus, AgentIconState> = {
  working: 'working',
  monitoring: 'working',
  blocked: 'permission',
  waiting: 'question',
  permission: 'permission',
  interrupted: 'paused',
  failed: 'failed',
  done: 'review',
  idle: 'idle',
  unverifiable: 'idle',
  unconfirmed: 'question'
}

// Worktree status has no read flag, so done cannot be told read from unread and stays Review.
function lookupIconState(table: Record<string, AgentIconState>, status: string): AgentIconState {
  return Object.hasOwn(table, status) ? table[status] : 'idle'
}

export function agentIconStateForWorktreeStatus(status: string): AgentIconState {
  return lookupIconState(WORKTREE_STATUS_ICON, status)
}

export function agentIconStateForListStatus(status: string, unread?: boolean): AgentIconState {
  return status === 'done' && unread === false ? 'idle' : lookupIconState(LIST_STATUS_ICON, status)
}
