import { defineFixture } from '../../component-fixtures/component-fixture'
import { AgentStateIcon } from './AgentStateIcon'
import type { AgentIconState } from './agent-icon-states'

const ALL_STATES: AgentIconState[] = [
  'permission',
  'question',
  'review',
  'failed',
  'working',
  'watching',
  'thinking',
  'idle',
  'paused'
]

function IconGrid({ size, still }: { size: number; still?: boolean }): React.JSX.Element {
  return (
    <ul className="grid grid-cols-2 gap-x-6 gap-y-3 text-xs">
      {ALL_STATES.map((state) => (
        <li key={state} className="flex items-center gap-2">
          <AgentStateIcon state={state} size={size} still={still} label={null} />
          <span className="text-muted-foreground">{state}</span>
        </li>
      ))}
    </ul>
  )
}

export const allStates = defineFixture({ width: 420, render: () => <IconGrid size={14} /> })

export const allStatesSmall = defineFixture({ width: 420, render: () => <IconGrid size={12} /> })

export const allStatesLarge = defineFixture({ width: 420, render: () => <IconGrid size={32} /> })

export const allStatesStill = defineFixture({
  width: 420,
  render: () => <IconGrid size={14} still />
})
