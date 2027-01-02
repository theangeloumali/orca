import { describe, expect, it } from 'vitest'
import {
  diffPersistedUIWriteFields,
  capturePersistedUIWriteBaseline
} from '@/store/slices/ui/persisted-ui-write-baseline'
import { useAppStore } from '@/store'
import { toWebTerminalSurfaceTabId } from '#shared/workspace-layout/terminal-surface-id'
import { MAX_SAVED_AGENT_RANKS, orderAgentsByRank, rankAgentsInOrder } from './agent-row-order'

describe('orderAgentsByRank', () => {
  const dragged = rankAgentsInOrder({}, ['orchestrator', 'my-list', 'sound'])

  it('lists agents in the dragged order', () => {
    expect(orderAgentsByRank(['my-list', 'sound', 'orchestrator'], dragged)).toEqual([
      'orchestrator',
      'my-list',
      'sound'
    ])
  })

  it('lists a new agent last without moving the others', () => {
    expect(orderAgentsByRank(['brand-new', 'my-list', 'orchestrator'], dragged)).toEqual([
      'orchestrator',
      'my-list',
      'brand-new'
    ])
  })

  it('ignores a closed agent that still has a rank', () => {
    expect(orderAgentsByRank(['sound', 'orchestrator'], dragged)).toEqual(['orchestrator', 'sound'])
  })

  it('returns the same array when nothing was dragged or nothing moves', () => {
    const neverDragged = ['a', 'b']
    const alreadyOrdered = ['orchestrator', 'my-list']
    expect(orderAgentsByRank(neverDragged, dragged)).toBe(neverDragged)
    expect(orderAgentsByRank(alreadyOrdered, dragged)).toBe(alreadyOrdered)
  })
})

describe('rankAgentsInOrder', () => {
  it('shares one order between the desktop and a web client that mirrors its terminals', () => {
    const leafId = '11111111-1111-4111-8111-111111111111'
    const onDesktop = ['tab-a', 'tab-b'].map((tabId) => `${tabId}:${leafId}`)
    const onWeb = ['tab-a', 'tab-b'].map((tabId) => `${toWebTerminalSurfaceTabId(tabId)}:${leafId}`)
    const draggedOnWeb = rankAgentsInOrder({}, onWeb.toReversed())
    expect(orderAgentsByRank(onDesktop, draggedOnWeb)).toEqual(onDesktop.toReversed())
    expect(orderAgentsByRank(onWeb, draggedOnWeb)).toEqual(onWeb.toReversed())
  })

  it("leaves another workspace's order alone", () => {
    const first = rankAgentsInOrder({}, ['b', 'a'])
    const both = rankAgentsInOrder(first, ['y', 'x'])
    expect(orderAgentsByRank(['a', 'b'], both)).toEqual(['b', 'a'])
    expect(orderAgentsByRank(['x', 'y'], both)).toEqual(['y', 'x'])
  })

  it('drops the oldest saved agents once the record is full', () => {
    const many = Array.from({ length: MAX_SAVED_AGENT_RANKS }, (_, index) => `old-${index}`)
    const ranks = rankAgentsInOrder(rankAgentsInOrder({}, many), ['new-1', 'new-2'])
    expect(Object.keys(ranks)).toHaveLength(MAX_SAVED_AGENT_RANKS)
    expect(ranks['old-0']).toBeUndefined()
    expect(ranks['new-2']).toBe(2)
  })
})

it('saves a dragged order and restores it after a restart', () => {
  const baseline = capturePersistedUIWriteBaseline(useAppStore.getState())
  useAppStore.getState().setAgentOrder(['b', 'a'])
  const saved = diffPersistedUIWriteFields(
    capturePersistedUIWriteBaseline(useAppStore.getState()),
    baseline
  )
  expect(saved).toEqual({ agentRankByPaneKey: { b: 1, a: 2 } })
})
