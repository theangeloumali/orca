import { describe, expect, it } from 'vitest'
import { chatsMayBeWorking } from './heal-chat-wait'

const attached = { exit: null, attachedByCaller: true as const }
const kept = { exit: null }
const ended = { exit: { code: 0, signal: null } }

describe('chatsMayBeWorking', () => {
  it('is false when the service runs no live chat relay, whatever other chats do', () => {
    expect(chatsMayBeWorking([], true)).toBe(false)
    expect(chatsMayBeWorking([ended], true)).toBe(false)
  })

  it('is true while a live relay on the service is not attached to this app', () => {
    expect(chatsMayBeWorking([attached, kept], false)).toBe(true)
  })

  it('follows the attached chats once every live relay is this app’s', () => {
    expect(chatsMayBeWorking([attached], false)).toBe(false)
    expect(chatsMayBeWorking([attached], true)).toBe(true)
  })

  it('is true when the service did not answer its relay listing', () => {
    expect(chatsMayBeWorking(null, false)).toBe(true)
  })
})
