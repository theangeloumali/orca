import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const PANE = 'dev-app-pane'

describe('agent plugin writes when a pane starts', () => {
  let root = ''
  let userData = ''
  let agentDir = ''

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'orca-dev-plugins-'))
    userData = join(root, 'userData')
    agentDir = join(root, 'agent-home')
    mkdirSync(userData)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
    rmSync(root, { recursive: true, force: true })
  })

  async function loadServices(devApp: boolean) {
    vi.stubGlobal('ORCA_FORK_DEV_APP', devApp)
    vi.resetModules()
    const { setAppEnvironment } = await import('#shared/app-lifecycle/app-environment')
    setAppEnvironment({
      getPath: () => userData,
      getAppPath: () => userData,
      getVersion: () => '0.0.0',
      isPackaged: () => false,
      getCliLauncherPath: () => join(root, 'orca'),
      onWillQuit: () => {},
      exit: () => {},
      getAppMetrics: () => []
    })
    const { openCodeHookService } = await import('../../opencode/status-hooks/hook-service')
    const { piTitlebarExtensionService, ORCA_MANAGED_EXTENSION_MARKER } =
      await import('../../pi/managed-extensions/titlebar-extension-service')
    return { openCodeHookService, piTitlebarExtensionService, ORCA_MANAGED_EXTENSION_MARKER }
  }

  it('leaves the default OpenCode folder to prod in Orca Dev', async () => {
    const { openCodeHookService } = await loadServices(true)
    expect(openCodeHookService.buildPtyEnv(PANE, undefined, agentDir)).toEqual({})
    expect(existsSync(agentDir)).toBe(false)
  })

  it('still builds the OpenCode overlay inside its own data folder in Orca Dev', async () => {
    const { openCodeHookService } = await loadServices(true)
    mkdirSync(agentDir)
    const overlay = openCodeHookService.buildPtyEnv(PANE, agentDir).OPENCODE_CONFIG_DIR
    expect(overlay.startsWith(userData)).toBe(true)
    expect(existsSync(join(overlay, 'plugins'))).toBe(true)
    expect(existsSync(join(agentDir, 'plugins'))).toBe(false)
  })

  it.each(['pi', 'omp', 'prime-agent'] as const)(
    'leaves the %s agent folder to prod in Orca Dev',
    async (kind) => {
      const { piTitlebarExtensionService } = await loadServices(true)
      const env = piTitlebarExtensionService.buildPtyEnv(PANE, agentDir, kind)
      expect(Object.values(env)).toContain(agentDir)
      expect(existsSync(agentDir)).toBe(false)
    }
  )

  it('gives OMP a status extension from its own data folder in Orca Dev', async () => {
    const { piTitlebarExtensionService } = await loadServices(true)
    const path = piTitlebarExtensionService.buildPtyEnv(
      PANE,
      agentDir,
      'omp'
    ).ORCA_OMP_STATUS_EXTENSION
    expect(path.startsWith(userData)).toBe(true)
    expect(existsSync(path)).toBe(true)
  })

  it('loads the status extension prod installed instead of a second copy in Orca Dev', async () => {
    const { piTitlebarExtensionService, ORCA_MANAGED_EXTENSION_MARKER } = await loadServices(true)
    const installed = join(agentDir, 'extensions', 'orca-agent-status.ts')
    const prodSource = `// ${ORCA_MANAGED_EXTENSION_MARKER}\nprod\n`
    mkdirSync(join(agentDir, 'extensions'), { recursive: true })
    writeFileSync(installed, prodSource)
    const env = piTitlebarExtensionService.buildPtyEnv(PANE, agentDir, 'omp')
    expect(env.ORCA_OMP_STATUS_EXTENSION).toBe(installed)
    expect(readFileSync(installed, 'utf8')).toBe(prodSource)
  })

  it('installs into both folders in prod', async () => {
    const { openCodeHookService, piTitlebarExtensionService } = await loadServices(false)
    openCodeHookService.buildPtyEnv(PANE, undefined, join(agentDir, 'opencode'))
    piTitlebarExtensionService.buildPtyEnv(PANE, join(agentDir, 'pi'), 'pi')
    expect(existsSync(join(agentDir, 'opencode', 'plugins'))).toBe(true)
    expect(existsSync(join(agentDir, 'pi', 'extensions', 'orca-agent-status.ts'))).toBe(true)
  })
})
