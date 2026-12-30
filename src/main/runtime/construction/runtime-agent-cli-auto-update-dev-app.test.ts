import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type * as OrcaDevAppFlag from '#shared/fork/orca-dev-app-flag'
import { createDefaultLocalOrcaProfile } from '#shared/orca-profiles/orca-profiles'
import { initializeActiveTeamProfile } from '../../orca-profiles/cloud-auth/active-team-capabilities'
import { closeTestStores, createStore, testState } from '../../persistence/persistence-test-harness'
import { OrcaRuntimeService } from '../orca-runtime'
import { agentCliAutoUpdate } from './runtime-agent-cli-auto-update'

const app = vi.hoisted(() => ({ isOrcaDev: false }))
const startAutomaticUpdates = vi.hoisted(() => vi.fn<() => Promise<void>>(async () => {}))

vi.mock('#shared/fork/orca-dev-app-flag', async (original) => ({
  ...(await original<typeof OrcaDevAppFlag>()),
  get IS_ORCA_DEV_APP() {
    return app.isOrcaDev
  }
}))
vi.mock('../../agent-cli-update/agent-cli-auto-update', () => ({
  createAgentCliAutoUpdate: () => ({ activate: startAutomaticUpdates, dispose: () => {} })
}))

beforeEach(() => {
  testState.dir = mkdtempSync(join(tmpdir(), 'cli-auto-update-dev-app-'))
  initializeActiveTeamProfile(testState.dir, createDefaultLocalOrcaProfile(1))
  startAutomaticUpdates.mockClear()
})

afterEach(async () => {
  app.isOrcaDev = false
  await closeTestStores()
  rmSync(testState.dir, { recursive: true, force: true })
})

it.each([
  { name: 'Orca', isOrcaDev: false, starts: 1 },
  { name: 'Orca Dev', isOrcaDev: true, starts: 0 }
])(
  '$name starts automatic updates of the shared Claude Code $starts times',
  async ({ isOrcaDev, starts }) => {
    app.isOrcaDev = isOrcaDev
    const runtime = new OrcaRuntimeService(createStore())
    runtime.parts.chats.structuredAgentSessionLaunchContinuation.start()
    const service = agentCliAutoUpdate(runtime)
    service.activate()
    await service.ready
    await service.get()
    await new Promise((resolve) => setImmediate(resolve))
    expect(startAutomaticUpdates).toHaveBeenCalledTimes(starts)
  }
)
