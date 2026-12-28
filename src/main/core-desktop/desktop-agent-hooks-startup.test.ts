import { beforeEach, describe, expect, it, vi } from 'vitest'

const startManagedDesktopAgentHooks = vi.fn()
vi.mock('../agent-hooks/installation/managed-agent-hook-startup', () => ({
  startDesktopAgentHooks: startManagedDesktopAgentHooks
}))

const host = {
  store: {
    profileBornThisLoad: false,
    getSettings: vi.fn(),
    updateSettingsAndFlush: vi.fn()
  },
  providerMaintenanceReady: Promise.resolve(),
  isPackaged: true,
  isQuitting: () => false,
  resolveCodexAccountHomes: () => [],
  resolveCodexLaunchHome: () => null
}

describe('startDesktopAgentHooks', () => {
  beforeEach(() => {
    startManagedDesktopAgentHooks.mockClear()
  })

  it('reconciles the Codex and managed agent hooks in prod', async () => {
    const { startDesktopAgentHooks } = await import('./desktop-agent-hooks-startup')
    startDesktopAgentHooks(host, false)
    expect(startManagedDesktopAgentHooks).toHaveBeenCalledWith({
      ...host,
      installManagedHooks: true
    })
  })

  it("never writes prod's ~/.codex hook entries or ~/.orca/agent-hooks from Orca Dev", async () => {
    const { startDesktopAgentHooks } = await import('./desktop-agent-hooks-startup')
    startDesktopAgentHooks(host, true)
    expect(startManagedDesktopAgentHooks).not.toHaveBeenCalled()
  })
})
