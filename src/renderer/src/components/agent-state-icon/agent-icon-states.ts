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

// A waiting agent has no tool name to approve, so waiting and blocked are Question; permission is the tool prompt.
const LIST_STATUS_ICON: Record<AgentListStatus, AgentIconState> = {
  working: 'working',
  monitoring: 'working',
  blocked: 'question',
  waiting: 'question',
  permission: 'permission',
  interrupted: 'paused',
  failed: 'failed',
  done: 'review',
  idle: 'idle',
  unverifiable: 'idle',
  unconfirmed: 'question'
}

function lookupIconState(table: Record<string, AgentIconState>, status: string): AgentIconState {
  return Object.hasOwn(table, status) ? table[status] : 'idle'
}

export function agentIconStateForWorktreeStatus(status: string): AgentIconState {
  return lookupIconState(WORKTREE_STATUS_ICON, status)
}

export function agentIconStateForListStatus(status: string): AgentIconState {
  return lookupIconState(LIST_STATUS_ICON, status)
}
