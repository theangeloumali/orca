import type { AgentListStatus } from '#shared/agent-status/presentation/agent-list-status'
import type { WorktreeStatus } from '#shared/worktree/row-display/worktree-status-rollup'

export type AgentIconState =
  | 'permission'
  | 'question'
  | 'review'
  | 'failed'
  | 'working'
  | 'watching'
  | 'thinking'
  | 'idle'
  | 'paused'

export type AgentIconMotion = 'trace' | 'orbit' | 'flip' | 'halo' | 'none'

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
  watching: 'orbit',
  thinking: 'flip',
  idle: 'none',
  paused: 'none'
}

// Orca never reports Thinking apart from Working, so no status maps to it; the icon ships for when it does.
const WORKTREE_STATUS_ICON: Record<WorktreeStatus, AgentIconState> = {
  working: 'working',
  monitoring: 'watching',
  permission: 'permission',
  failed: 'failed',
  interrupted: 'paused',
  unconfirmed: 'question',
  done: 'review',
  active: 'idle',
  inactive: 'idle'
}

// State table shared with zkidz-claude-team mods/zk-fleet/src/agent-states.ts and scripts/fleet/agents.sh.
// Waiting reads the caller's tool name (no name → Question); done is Idle only when the caller says it was read.
const LIST_STATUS_ICON: Record<AgentListStatus, AgentIconState> = {
  working: 'working',
  monitoring: 'watching',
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

// A caller that omits the read flag cannot tell read from unread, so done stays Review.
function lookupIconState(table: Record<string, AgentIconState>, status: string): AgentIconState {
  return Object.hasOwn(table, status) ? table[status] : 'idle'
}

// Kept in step with QUESTION_TOOLS in the zk-fleet copy; names compare lowercased without punctuation.
const QUESTION_TOOLS: ReadonlySet<string> = new Set([
  'askuserquestion',
  'requestuserinput',
  'requestuserinputasync'
])

function isQuestionTool(toolName: string): boolean {
  return QUESTION_TOOLS.has(toolName.replaceAll(/[^a-z0-9]/gi, '').toLowerCase())
}

export function agentIconStateForWorktreeStatus(status: string, unread?: boolean): AgentIconState {
  return status === 'done' && unread === false
    ? 'idle'
    : lookupIconState(WORKTREE_STATUS_ICON, status)
}

type ListIconContext = { unread?: boolean; toolName?: string }

export function agentIconStateForListStatus(
  status: string,
  { unread, toolName }: ListIconContext = {}
): AgentIconState {
  if (status === 'done' && unread === false) {
    return 'idle'
  }
  if (status === 'waiting' && toolName && !isQuestionTool(toolName)) {
    return 'permission'
  }
  return lookupIconState(LIST_STATUS_ICON, status)
}
