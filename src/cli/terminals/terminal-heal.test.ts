import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TerminalServiceHealResult } from '#shared/terminal/daemon/terminal-service-heal-result'
import { RuntimeClient } from '../runtime/client'
import { terminalHealHandler } from './terminal-heal'

function runHeal(result: TerminalServiceHealResult, json = false) {
  const client = new RuntimeClient(process.cwd())
  const call = vi.spyOn(client, 'call').mockResolvedValue({
    id: 'call',
    ok: true,
    result,
    _meta: { runtimeId: 'host' }
  })
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  return terminalHealHandler({ client, cwd: process.cwd(), flags: new Map(), json }).then(() => ({
    call,
    printed: log.mock.calls.map(([line]) => String(line))
  }))
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('orca terminal heal', () => {
  it('asks the host to heal its terminal service and reports the restart count', async () => {
    const { call, printed } = await runHeal({ status: 'healed', restartedTerminals: 3 })

    expect(call.mock.calls).toEqual([['terminal.healService']])
    expect(printed).toEqual(['Terminal service restarted (3 terminals restarted).'])
  })

  it('uses the singular for one restarted terminal', async () => {
    const { printed } = await runHeal({ status: 'healed', restartedTerminals: 1 })

    expect(printed).toEqual(['Terminal service restarted (1 terminal restarted).'])
  })

  it.each([
    ['not_macos', 'only needed on macOS'],
    ['not_stale', 'the terminal service could not be inspected'],
    [
      'fresh_service_also_denied',
      'a fresh service would be denied too; grant Orca folder access in System Settings'
    ],
    ['rate_limited', 'it was restarted moments ago'],
    ['in_flight', 'a restart is already running'],
    ['no_service', 'no local terminal service on that machine'],
    ['service_replaced', 'the terminal service that hit the problem was already replaced']
  ] as const)('explains a skipped heal (%s) plainly', async (reason, sentence) => {
    const { printed } = await runHeal({ status: 'skipped', reason })

    expect(printed).toEqual([`Terminal service not restarted: ${sentence}.`])
    expect(process.exitCode ?? 0).toBe(0)
  })

  it('prints the raw result envelope with --json', async () => {
    const { printed } = await runHeal({ status: 'skipped', reason: 'no_service' }, true)

    expect(JSON.parse(printed.join('\n'))).toMatchObject({
      ok: true,
      result: { status: 'skipped', reason: 'no_service' }
    })
  })

  it('lets a failed restart reach the CLI error reporter', async () => {
    const client = new RuntimeClient(process.cwd())
    vi.spyOn(client, 'call').mockRejectedValue(new Error('restart failed'))

    await expect(
      terminalHealHandler({ client, cwd: process.cwd(), flags: new Map(), json: false })
    ).rejects.toThrow('restart failed')
  })
})
