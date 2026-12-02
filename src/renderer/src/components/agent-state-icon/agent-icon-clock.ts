import type React from 'react'
import { anchorToDocumentClock } from '@/components/ui/shared-animation-clock'

// Keyframes in agent-state-icons.css; each loop lasts one 2.4 s beat, so every row lands on the same frame.
const AGENT_ICON_LOOP_NAMES = ['agent-icon-trace', 'agent-icon-flip', 'agent-icon-halo']

export function handleAgentIconAnimationStart(event: React.AnimationEvent<HTMLElement>): void {
  if (AGENT_ICON_LOOP_NAMES.includes(event.animationName)) {
    anchorToDocumentClock(event, event.animationName)
  }
}
