import { describe, expect, it, vi } from 'vitest'
import { someRelayedAgentWorking } from './structured-agent-session-relayed-work'

const child = { phase: 'ready' as const }
const sessions = new Map([
  ['local', { child }],
  ['relayed-busy', { child }],
  ['relayed-idle', { child }]
])
const runsUnderDaemon = (sessionId: string) => sessionId.startsWith('relayed')

describe('someRelayedAgentWorking', () => {
  it('is true when a chat whose agent the terminal daemon runs is mid-reply', async () => {
    const isWorking = vi.fn(async (sessionId: string) => sessionId === 'relayed-busy')

    await expect(someRelayedAgentWorking(sessions, isWorking, runsUnderDaemon)).resolves.toBe(true)
    expect(isWorking).not.toHaveBeenCalledWith('local')
  })

  it('ignores working chats whose agent runs in the app', async () => {
    await expect(
      someRelayedAgentWorking(sessions, async (sessionId) => sessionId === 'local', runsUnderDaemon)
    ).resolves.toBe(false)
  })

  it('reads an unreadable chat as not working', async () => {
    await expect(
      someRelayedAgentWorking(
        sessions,
        async () => {
          throw new Error('journal closed')
        },
        runsUnderDaemon
      )
    ).resolves.toBe(false)
  })
})
