import { describe, expect, it, vi } from 'vitest'
import { someRelayedAgentWorking } from './structured-agent-session-relayed-work'

const child = { phase: 'ready' as const }

describe('someRelayedAgentWorking', () => {
  it('is true when a chat whose agent the terminal daemon runs is mid-reply', async () => {
    const sessions = new Map([
      ['local', { child }],
      ['relayed', { child }]
    ])
    const isWorking = vi.fn(async (sessionId: string) => sessionId === 'relayed')

    await expect(
      someRelayedAgentWorking(sessions, isWorking, (sessionId) => sessionId === 'relayed')
    ).resolves.toBe(true)
  })

  it('ignores working chats whose agent runs in the app, and idle relayed chats', async () => {
    const sessions = new Map([
      ['local', { child }],
      ['relayed', { child }]
    ])
    const isWorking = vi.fn(async (sessionId: string) => sessionId === 'local')

    await expect(
      someRelayedAgentWorking(sessions, isWorking, (sessionId) => sessionId === 'relayed')
    ).resolves.toBe(false)
    expect(isWorking).not.toHaveBeenCalledWith('local')
  })

  it('reads an unreadable chat as not working', async () => {
    const sessions = new Map([['relayed', { child }]])

    await expect(
      someRelayedAgentWorking(
        sessions,
        async () => {
          throw new Error('journal closed')
        },
        () => true
      )
    ).resolves.toBe(false)
  })
})
