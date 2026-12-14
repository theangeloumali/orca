import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import type { TerminalHealResult } from '../../../../../cli/terminals/terminal-heal'
import type { TerminalServiceHealResult } from '../../../../daemon/heal/terminal-service-heal'
import { OrcaRuntimeService } from '../../../orca-runtime'
import { RpcDispatcher } from '../../dispatcher'
import { TERMINAL_HEAL_METHODS } from './terminal-heal-method'
import { TERMINAL_METHODS } from './terminal'

const { healTerminalService } = vi.hoisted(() => ({ healTerminalService: vi.fn() }))
vi.mock('../../../../daemon/heal/terminal-service-heal', () => ({ healTerminalService }))

function dispatchHeal() {
  const dispatcher = new RpcDispatcher({
    runtime: new OrcaRuntimeService(),
    methods: TERMINAL_HEAL_METHODS
  })
  return dispatcher.dispatch(
    { id: 'req-1', authToken: '', method: 'terminal.healService', params: {} },
    { callerScope: { kind: 'mobile', delegated: false } }
  )
}

describe('terminal.healService', () => {
  beforeEach(() => {
    healTerminalService.mockReset()
  })

  it('keeps the CLI mirror of the heal result in sync', () => {
    expectTypeOf<TerminalHealResult>().toEqualTypeOf<TerminalServiceHealResult>()
  })

  it('heals as a remote request and returns the heal result', async () => {
    healTerminalService.mockResolvedValue({ status: 'healed', restartedTerminals: 3 })

    const response = await dispatchHeal()

    expect(healTerminalService).toHaveBeenCalledWith('remote_request')
    expect(response).toMatchObject({
      ok: true,
      result: { status: 'healed', restartedTerminals: 3 }
    })
  })

  it('returns a skipped result without raising an error', async () => {
    healTerminalService.mockResolvedValue({ status: 'skipped', reason: 'in_flight' })

    const response = await dispatchHeal()

    expect(response).toMatchObject({ ok: true, result: { status: 'skipped', reason: 'in_flight' } })
  })

  it('reports a failed restart as an error response', async () => {
    healTerminalService.mockRejectedValue(new Error('restart failed'))

    const response = await dispatchHeal()

    expect(response.ok).toBe(false)
  })

  it('needs host-admin, as the existing daemon restart does', () => {
    expect(TERMINAL_HEAL_METHODS[0]?.permission).toBe('host-admin')
  })

  it('is appended after the released terminal methods', () => {
    expect(TERMINAL_METHODS.at(-1)?.name).toBe('terminal.healService')
  })
})
