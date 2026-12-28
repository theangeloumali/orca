import { afterEach, expect, it, vi } from 'vitest'

const MUSE_HOME = '/tmp/muse-account-home'
const ensureMuseHooks = vi.hoisted(() => vi.fn())
vi.mock('../../agent-hooks/installation/managed-agent-hook-registry', async (original) => ({
  ...(await original<object>()),
  ensureMuseManagedHooksForConfigHome: ensureMuseHooks
}))
vi.mock('../../managed-data-accounts/launch-environment', () => ({
  applyManagedDataAccountEnvironment: () => ({ museConfigHome: MUSE_HOME })
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
  ensureMuseHooks.mockClear()
})

async function startMusePane(devApp: boolean): Promise<void> {
  vi.stubGlobal('ORCA_FORK_DEV_APP', devApp)
  vi.resetModules()
  const { buildPtyHostEnv } = await import('./assembly')
  buildPtyHostEnv(
    'pane-1',
    {},
    {
      isPackaged: true,
      userDataPath: '/tmp/muse-user-data',
      selectedCodexHomePath: null,
      agentStatusHooksEnabled: true,
      launchAgent: 'muse',
      launchCommand: 'muse'
    }
  )
}

it('leaves the shared Muse hook script to the released app in Orca Dev', async () => {
  await startMusePane(true)
  expect(ensureMuseHooks).not.toHaveBeenCalled()
})

it('still installs the Muse hooks in the released app', async () => {
  await startMusePane(false)
  expect(ensureMuseHooks).toHaveBeenCalledWith(MUSE_HOME)
})
