import { describe, expect, it } from 'vitest'
import { chatsMayBeWorking } from './heal-chat-wait'

describe('chatsMayBeWorking', () => {
  it('is false when the service runs no chat relays', () => {
    expect(chatsMayBeWorking(0, null)).toBe(false)
  })

  it('is true while a relay has not been reattached by this app', () => {
    expect(chatsMayBeWorking(2, { attached: 1, working: false })).toBe(true)
    expect(chatsMayBeWorking(1, null)).toBe(true)
  })

  it('follows the attached chats once every relay is reattached', () => {
    expect(chatsMayBeWorking(2, { attached: 2, working: false })).toBe(false)
    expect(chatsMayBeWorking(2, { attached: 2, working: true })).toBe(true)
  })
})
