import type { AgentIconState } from './agent-icon-states'

// Paths from the approved mock-up; discs draw them at 0.54 scale inside a 24-unit circle.
export const AGENT_ICON_GLYPH_PATHS: Record<AgentIconState, readonly string[]> = {
  permission: ['M8 11V8.5a4 4 0 0 1 8 0V11', 'M6 11h12v9H6z'],
  question: ['M8.5 8.5a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.2-1.5 2.3v.5', 'M12 19.5h.01'],
  review: [
    'M1.5 12S5 5.5 12 5.5 22.5 12 22.5 12 19 18.5 12 18.5 1.5 12 1.5 12Z',
    'M12 10.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z'
  ],
  failed: ['M6.5 6.5l11 11', 'M17.5 6.5l-11 11'],
  working: ['M2 12h4l3-8 6 16 3-8h4'],
  watching: ['M12 4.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15Z'],
  thinking: [
    'M6 2.5h12',
    'M6 21.5h12',
    'M7.5 2.5V6L12 12l-4.5 6v3.5',
    'M16.5 2.5V6L12 12l4.5 6v3.5'
  ],
  idle: ['M12 4.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15Z'],
  paused: ['M9 5v14', 'M15 5v14']
}

/** The sliding Working trace: two tiles wide, scrolled one tile per beat. */
export const AGENT_ICON_TRACE_PATH = 'M0 12H6L9 4L15 20L18 12H30L33 4L39 20L42 12H48'

export const AGENT_ICON_ORBIT_DOT_PATH = 'M12 4.5h.01'
