import { expect, it, vi } from 'vitest'

const chats = vi.hoisted((): { host: { reads: object } | null } => ({ host: null }))
vi.mock('../../../daemon/heal/terminal-service-heal', () => ({
  healStaleTerminalServiceAfterStartup: async () => ({ status: 'skipped', reason: 'not_stale' })
}))
vi.mock(
  '../../../native-chat/agent-session-wire/host/structured-agent-session-registry',
  async (original) => ({
    ...(await original<object>()),
    getStructuredAgentSessionHost: () => chats.host
  })
)

import { attachedChatWorking } from '../../../daemon/heal/heal-chat-wait'
import { RebootResume } from './reboot-resume-runtime'

it('tells the terminal service repair whether an attached chat is mid-reply', async () => {
  let working = true
  const host = { reads: { relayedAgentWorking: async () => working } }
  chats.host = host
  working = false
  expect(await attachedChatWorking()).toBe(true)

  working = true
  const resume: RebootResume = Object.create(RebootResume.prototype)
  resume.start()
  expect(await attachedChatWorking()).toBe(true)

  working = false
  expect(await attachedChatWorking()).toBe(false)

  working = true
  chats.host = null
  expect(await attachedChatWorking()).toBe(false)
})
