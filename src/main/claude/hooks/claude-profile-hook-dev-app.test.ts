import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const PRODUCTION_SCRIPT = 'production script'
const SCRIPT_FILE_NAME = process.platform === 'win32' ? 'claude-hook.cmd' : 'claude-hook.sh'

describe('Claude account hooks', () => {
  let home: string
  let productionScriptPath: string
  let configDir: string

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'orca-dev-claude-hooks-'))
    vi.stubEnv('HOME', home)
    vi.stubEnv('USERPROFILE', home)
    const productionScripts = join(home, '.orca', 'agent-hooks')
    productionScriptPath = join(productionScripts, SCRIPT_FILE_NAME)
    configDir = join(home, 'account-home')
    mkdirSync(productionScripts, { recursive: true })
    mkdirSync(configDir)
    writeFileSync(productionScriptPath, PRODUCTION_SCRIPT)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.resetModules()
    rmSync(home, { recursive: true, force: true })
  })

  async function installAccountHooks() {
    vi.resetModules()
    const { ClaudeHookService } = await import('../hook-service')
    return new ClaudeHookService().install({ configDir })
  }

  it("runs prod's hook script in Orca Dev without rewriting it", async () => {
    vi.stubGlobal('ORCA_FORK_DEV_APP', true)
    expect((await installAccountHooks()).state).toBe('installed')
    expect(readFileSync(productionScriptPath, 'utf8')).toBe(PRODUCTION_SCRIPT)
  })

  it('writes the hook script in Orca Dev when prod has none', async () => {
    rmSync(productionScriptPath)
    vi.stubGlobal('ORCA_FORK_DEV_APP', true)
    expect((await installAccountHooks()).state).toBe('installed')
    expect(readFileSync(productionScriptPath, 'utf8')).not.toBe('')
  })

  it('refreshes the shared hook script outside Orca Dev', async () => {
    expect((await installAccountHooks()).state).toBe('installed')
    expect(readFileSync(productionScriptPath, 'utf8')).not.toBe(PRODUCTION_SCRIPT)
  })
})
