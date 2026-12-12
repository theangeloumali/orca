import type { TuiAgent } from '../../../shared/agent-launch/catalog/tui-agent'

/** A pane whose resumed agent was mid-turn when the reboot cut it. */
export type RebootContinueRequest = {
  paneKey: string
  agent: TuiAgent
  sessionId: string
  /** A turn that began after this is someone's own: the continue is dropped. */
  spawnedAt: number
}
