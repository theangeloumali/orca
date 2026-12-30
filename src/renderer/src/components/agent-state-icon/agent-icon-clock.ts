import type React from 'react'
import {
  AGENT_ICON_LOOP_NAMES,
  anchorToDocumentClock
} from '@/components/ui/shared-animation-clock'

export function handleAgentIconAnimationStart(event: React.AnimationEvent<HTMLElement>): void {
  if (AGENT_ICON_LOOP_NAMES.includes(event.animationName)) {
    anchorToDocumentClock(event, event.animationName)
  }
}
