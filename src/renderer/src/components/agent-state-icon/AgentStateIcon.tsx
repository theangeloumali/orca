import React, { useEffect, useState } from 'react'
import { cn } from '@/lib/class-names'
import { usePrefersReducedMotion } from '@/hooks/theme/usePrefersReducedMotion'
import { observeOffscreenAnimation } from '@/lib/window-activity/offscreen-animation-pause'
import { handleAgentIconAnimationStart } from './agent-icon-clock'
import {
  AGENT_ICON_GLYPH_PATHS,
  AGENT_ICON_ORBIT_DOT_PATH,
  AGENT_ICON_TRACE_PATH
} from './agent-icon-glyphs'
import { AGENT_ICON_DISC_STATES, AGENT_ICON_MOTION, type AgentIconState } from './agent-icon-states'
import { useAgentIconMotionActive, useAgentIconWindowVisible } from './use-agent-icon-motion-active'

const LEAVE_MS = 190

type SizeStyle = React.CSSProperties & Record<`--${string}`, string | number>

type AgentStateIconProps = {
  state: AgentIconState
  /** Pixel size; the set is drawn for 10-16. */
  size?: number
  /** Accessible name. Pass null only where a visible label sits beside the icon. */
  label: string | null
  /** Holds the canonical still drawing (asleep rows, reduced motion elsewhere). */
  still?: boolean
  className?: string
}

function GlyphPaths({ state }: { state: AgentIconState }): React.JSX.Element {
  return (
    <>
      {AGENT_ICON_GLYPH_PATHS[state].map((path) => (
        <path key={path} d={path} />
      ))}
    </>
  )
}

function Face({
  state,
  animated
}: {
  state: AgentIconState
  animated: boolean
}): React.JSX.Element {
  const motion = AGENT_ICON_MOTION[state]
  if (AGENT_ICON_DISC_STATES.has(state)) {
    return (
      <>
        {animated && motion === 'halo' ? (
          <span className="agent-state-icon__halo" data-agent-icon-halo="" />
        ) : null}
        <svg
          viewBox="0 0 24 24"
          className="agent-state-icon__disc"
          aria-hidden="true"
          focusable="false"
        >
          <circle cx="12" cy="12" r="12" />
          <g transform="matrix(.54 0 0 .54 5.5 5.5)">
            <GlyphPaths state={state} />
          </g>
        </svg>
      </>
    )
  }
  if (animated && motion === 'trace') {
    return (
      <span className="agent-state-icon__trace" data-agent-icon-trace="">
        <svg
          viewBox="0 0 48 24"
          className="agent-state-icon__line"
          aria-hidden="true"
          focusable="false"
        >
          <path d={AGENT_ICON_TRACE_PATH} />
        </svg>
      </span>
    )
  }
  return (
    <>
      <svg
        viewBox="0 0 24 24"
        className={cn(
          'agent-state-icon__line',
          animated && motion === 'flip' && 'agent-state-icon__flip'
        )}
        data-agent-icon-glyph=""
        aria-hidden="true"
        focusable="false"
      >
        <GlyphPaths state={state} />
      </svg>
      {motion === 'orbit' ? (
        <svg
          viewBox="0 0 24 24"
          className={cn('agent-state-icon__orbit-dot', animated && 'agent-state-icon__orbit')}
          aria-hidden="true"
          focusable="false"
        >
          <path d={AGENT_ICON_ORBIT_DOT_PATH} />
        </svg>
      ) : null}
    </>
  )
}

function useLeavingState(state: AgentIconState, animate: boolean): AgentIconState | null {
  const [shown, setShown] = useState<{ state: AgentIconState; leaving: AgentIconState | null }>({
    state,
    leaving: null
  })
  if (shown.state !== state) {
    setShown({ state, leaving: animate ? shown.state : null })
  }
  useEffect(() => {
    if (shown.leaving === null) {
      return
    }
    const timer = setTimeout(() => setShown((current) => ({ ...current, leaving: null })), LEAVE_MS)
    return () => clearTimeout(timer)
  }, [shown])
  return shown.leaving
}

export const AgentStateIcon = React.memo(function AgentStateIcon({
  state,
  size = 14,
  label,
  still = false,
  className
}: AgentStateIconProps): React.JSX.Element {
  const reducedMotion = usePrefersReducedMotion()
  const windowVisible = useAgentIconWindowVisible()
  const moving = useAgentIconMotionActive() && !still
  const animated = !still && !reducedMotion
  const leaving = useLeavingState(state, windowVisible)
  const style: SizeStyle = { width: size, height: size, '--agent-icon-steps': size }

  return (
    <span
      ref={observeOffscreenAnimation}
      onAnimationStart={handleAgentIconAnimationStart}
      role={label === null ? undefined : 'img'}
      aria-label={label ?? undefined}
      aria-hidden={label === null ? true : undefined}
      data-agent-state-icon={state}
      className={cn(
        'agent-state-icon',
        moving && 'agent-state-icon--moving',
        windowVisible && 'agent-state-icon--live',
        reducedMotion && 'agent-state-icon--reduced',
        className
      )}
      style={style}
    >
      {leaving !== null ? (
        <span
          key={`leave-${leaving}`}
          className="agent-state-icon__layer agent-state-icon__layer--leave"
        >
          <Face state={leaving} animated={false} />
        </span>
      ) : null}
      <span key={state} className="agent-state-icon__layer agent-state-icon__layer--enter">
        <Face state={state} animated={animated} />
      </span>
    </span>
  )
})
