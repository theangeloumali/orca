import { expect, it } from 'vitest'
import type { MatchableSettings } from '#shared/rpc-contract/client-ui/client-settings-rpc-results'
import { createSettingsMatchFollower, type SettingsMatchStatus } from './settings-match-follower'

const missingMethod = Object.assign(new Error('Unknown method'), { code: 'method_not_found' })

function replyWithTheme(theme: string, copiesAnother = false): MatchableSettings {
  return { settings: { theme }, unset: [], sidebar: {}, self: {}, computers: {}, copiesAnother }
}

function follower(read: () => Promise<MatchableSettings>, source: () => string | null) {
  const applied: unknown[] = []
  const statuses: SettingsMatchStatus[] = []
  const subject = createSettingsMatchFollower({
    source,
    read,
    apply: async (reply) => {
      applied.push(reply.settings.theme)
    },
    onStatus: (status) => statuses.push(status)
  })
  return { subject, applied, statuses }
}

it('applies the newest settings when the main computer changes again during a read', async () => {
  const first = Promise.withResolvers<MatchableSettings>()
  const replies = [first.promise, Promise.resolve(replyWithTheme('dark'))]
  const { subject, applied } = follower(
    () => replies.shift() ?? Promise.reject(new Error('read too often')),
    () => 'm5'
  )
  const running = subject.matchNow()
  const changedAgain = subject.matchNow()
  first.resolve(replyWithTheme('light'))
  await Promise.all([running, changedAgain])
  expect(applied.at(-1)).toBe('dark')
  expect(replies).toEqual([])
})

it('drops an answer from a computer that is no longer the chosen one', async () => {
  let source: string | null = 'm5'
  const answer = Promise.withResolvers<MatchableSettings>()
  const { subject, applied } = follower(
    () => answer.promise,
    () => source
  )
  const running = subject.matchNow()
  source = null
  answer.resolve(replyWithTheme('dark'))
  await running
  expect(applied).toEqual([])
})

it('changes nothing and says why when the main computer is old, copies another, or fails', async () => {
  const cases: [() => Promise<MatchableSettings>, SettingsMatchStatus][] = [
    [() => Promise.reject(missingMethod), 'outdated'],
    [() => Promise.resolve(replyWithTheme('dark', true)), 'copies-another'],
    [() => Promise.reject(new Error('socket closed')), 'failed']
  ]
  for (const [read, expected] of cases) {
    const { subject, applied, statuses } = follower(read, () => 'm5')
    await subject.matchNow()
    expect(applied, expected).toEqual([])
    expect(statuses.at(-1)).toBe(expected)
  }
})
