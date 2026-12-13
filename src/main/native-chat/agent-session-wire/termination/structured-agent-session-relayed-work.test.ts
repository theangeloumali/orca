import { describe, expect, it, vi } from 'vitest'
import { relayedAgentWork } from './structured-agent-session-relayed-work'

const child = { phase: 'ready' as const }
const sessions = new Map([
  ['local', { child }],
  ['relayed-busy', { child }],
  ['relayed-idle', { child }]
])
const runsUnderDaemon = (sessionId: string) => sessionId.startsWith('relayed')

describe('relayedAgentWork', () => {
  it('counts attached relayed agents and finds one mid-reply', async () => {
    const isWorking = vi.fn(async (sessionId: string) => sessionId === 'relayed-busy')

    await expect(relayedAgentWork(sessions, isWorking, runsUnderDaemon)).resolves.toEqual({
      attached: 2,
      working: true
    })
    expect(isWorking).not.toHaveBeenCalledWith('local')
  })

  it('ignores working chats whose agent runs in the app', async () => {
    await expect(
      relayedAgentWork(sessions, async (sessionId) => sessionId === 'local', runsUnderDaemon)
    ).resolves.toEqual({ attached: 2, working: false })
  })

  it('reads an unreadable chat as not working', async () => {
    await expect(
      relayedAgentWork(
        sessions,
        async () => {
          throw new Error('journal closed')
        },
        runsUnderDaemon
      )
    ).resolves.toEqual({ attached: 2, working: false })
  })
})
