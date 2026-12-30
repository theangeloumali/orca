import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as AppEnvironmentModule from '#shared/app-lifecycle/app-environment'
import { closeTestStores, createStore, testState } from '../../persistence/persistence-test-harness'

const hookWriters = vi.hoisted(() => ({
  startCodexHooks: vi.fn(),
  reconcileStartupManagedAgentHooks: vi.fn(),
  startDesktopAgentHooks: vi.fn(() => () => {}),
  refreshInstalledOpenCodeStatusPlugins: vi.fn()
}))

vi.mock('../../claude/agent-view/agent-view-service', () => ({
  getClaudeAgentViewService: () => ({ reconcile: async () => {} })
}))
vi.mock('../../codex/hooks/reconciliation/codex-hook-reconcile', () => ({
  startCodexHooks: hookWriters.startCodexHooks
}))
vi.mock('../../agent-hooks/installation/managed-agent-hook-startup', () => ({
  reconcileStartupManagedAgentHooks: hookWriters.reconcileStartupManagedAgentHooks,
  startDesktopAgentHooks: hookWriters.startDesktopAgentHooks
}))
vi.mock('../../opencode/status-hooks/opencode-status-plugin-startup-refresh', () => ({
  refreshInstalledOpenCodeStatusPlugins: hookWriters.refreshInstalledOpenCodeStatusPlugins
}))
vi.mock('../../agent-hooks/installation/agent-home-login-shell', () => ({
  adoptLoginShellAgentHomes: async () => {}
}))
vi.mock('../../agent-hooks/installation/local-agent-cli-presence', () => ({
  hydrateAgentCliShellPath: async () => {}
}))
vi.mock('#shared/app-lifecycle/app-environment', async (importOriginal) => ({
  ...(await importOriginal<typeof AppEnvironmentModule>()),
  getAppEnvironment: () => ({ isPackaged: () => false, getPath: () => testState.dir })
}))
// Its own dev-app test covers it; here it would read the real host list.
vi.mock('../../mcp-servers/agent-files/mcp-agent-file-sync', () => ({
  startMcpAgentFileSync: () => () => {}
}))

async function startHooks(devApp: boolean, desktopProfile = false): Promise<void> {
  const store = createStore()
  vi.stubGlobal('ORCA_FORK_DEV_APP', devApp)
  vi.resetModules()
  const { startOrcadManagedAgentHooks } = await import('./orcad-managed-agent-hooks')
  startOrcadManagedAgentHooks(
    store,
    () => {},
    () => {},
    { desktopProfile }
  ).readinessPublished()
  // adoptLoginShellAgentHomes resolves before the managed reconcile runs.
  await Promise.resolve()
  await Promise.resolve()
}

describe('orcad agent hooks in Orca Dev', () => {
  beforeEach(() => {
    testState.dir = mkdtempSync(join(tmpdir(), 'orca-dev-hooks-'))
  })

  afterEach(async () => {
    await closeTestStores()
    rmSync(testState.dir, { recursive: true, force: true })
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("an orcad Orca Dev started reconciles none of prod's user-global hooks", async () => {
    await startHooks(true)
    expect(hookWriters.startCodexHooks).not.toHaveBeenCalled()
    expect(hookWriters.reconcileStartupManagedAgentHooks).not.toHaveBeenCalled()
    expect(hookWriters.refreshInstalledOpenCodeStatusPlugins).not.toHaveBeenCalled()
  })

  it('an orcad Orca Dev started for the desktop profile starts no desktop hook pass', async () => {
    await startHooks(true, true)
    expect(hookWriters.startDesktopAgentHooks).not.toHaveBeenCalled()
    expect(hookWriters.refreshInstalledOpenCodeStatusPlugins).not.toHaveBeenCalled()
  })

  it('a prod orcad started for the desktop profile starts the desktop hook pass', async () => {
    await startHooks(false, true)
    expect(hookWriters.startDesktopAgentHooks).toHaveBeenCalledOnce()
  })

  it('a prod orcad still reconciles them', async () => {
    await startHooks(false)
    expect(hookWriters.startCodexHooks).toHaveBeenCalledOnce()
    expect(hookWriters.reconcileStartupManagedAgentHooks).toHaveBeenCalledOnce()
    expect(hookWriters.refreshInstalledOpenCodeStatusPlugins).toHaveBeenCalledOnce()
  })
})
