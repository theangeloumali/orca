import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  EnvironmentDoctorCommandResult,
  EnvironmentDoctorDeps
} from './environment-doctor-check'
import { checkGit, type GitCheckoutProbe } from './environment-doctor-git'

const CHECKOUT: GitCheckoutProbe = { kind: 'checkout', root: 'C:/repo', commonDir: 'C:/repo/.git' }
const WINDOWS_SSH = 'C:/Windows/System32/OpenSSH/ssh.exe'
const execFileAsync = promisify(execFile)

function result(code: number, stdout = ''): EnvironmentDoctorCommandResult {
  return { code, stdout, stderr: '', timedOut: false }
}

// Every probe fails except the config keys given, so the run ends at the "no remote" warning.
function depsWith(
  platform: NodeJS.Platform,
  config: Record<string, string>
): EnvironmentDoctorDeps {
  return {
    platform,
    prepare: async () => {},
    run: async (_program, args) => {
      const key = args[0] === 'config' ? args.at(-1) : undefined
      return key !== undefined && key in config ? result(0, `${config[key]}\n`) : result(1)
    },
    findCommands: async () => new Set(),
    detectAgents: async () => [],
    readFile: async () => null,
    exists: async () => false,
    isDirectory: async () => false,
    freeBytes: async () => null,
    runSetupScript: async () => result(0)
  }
}

async function rowIds(platform: NodeJS.Platform, config: Record<string, string> = {}) {
  const checks = await checkGit(CHECKOUT, depsWith(platform, config))
  return checks.map((row) => row.id)
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('checkGit Windows config rows', () => {
  it('warns when core.sshCommand is unset on win32', async () => {
    const checks = await checkGit(CHECKOUT, depsWith('win32', {}))
    const row = checks.find((entry) => entry.id === 'git.sshCommand')
    expect(row?.status).toBe('warn')
    expect(row?.remediation).toContain(WINDOWS_SSH)
  })

  it('no ssh row when core.sshCommand is set', async () => {
    expect(await rowIds('win32', { 'core.sshCommand': WINDOWS_SSH })).not.toContain(
      'git.sshCommand'
    )
  })

  it('points the ssh remediation at the real system root', async () => {
    vi.stubEnv('SystemRoot', 'D:\\Windows')
    const checks = await checkGit(CHECKOUT, depsWith('win32', {}))
    const row = checks.find((entry) => entry.id === 'git.sshCommand')
    expect(row?.remediation).toContain('D:/Windows/System32/OpenSSH/ssh.exe')
    expect(row?.remediation).not.toContain('C:/Windows')
  })

  it.each(['GIT_SSH_COMMAND', 'GIT_SSH'])('no ssh row when %s is set', async (name) => {
    vi.stubEnv(name, 'C:/Windows/System32/OpenSSH/ssh.exe')
    expect(await rowIds('win32')).not.toContain('git.sshCommand')
  })

  it('no ssh row on darwin', async () => {
    expect(await rowIds('darwin')).not.toContain('git.sshCommand')
  })

  it('warns when core.longpaths is not true on win32', async () => {
    const checks = await checkGit(CHECKOUT, depsWith('win32', { 'core.longpaths': 'false' }))
    expect(checks.find((entry) => entry.id === 'git.longpaths')?.status).toBe('warn')
    expect(await rowIds('win32')).toContain('git.longpaths')
  })

  it('no longpaths row when set', async () => {
    expect(await rowIds('win32', { 'core.longpaths': 'true' })).not.toContain('git.longpaths')
  })

  it('no longpaths row on darwin', async () => {
    expect(await rowIds('darwin')).not.toContain('git.longpaths')
  })
})

// Real git decides what counts as a boolean, so the doctor must not re-parse it.
describe('checkGit core.longpaths boolean spellings', () => {
  let repoDir = ''
  let isolatedHome = ''
  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(repoDir, { recursive: true, force: true })
    await rm(isolatedHome, { recursive: true, force: true })
  })

  async function longpathRowFor(value: string | null): Promise<string | undefined> {
    repoDir = await mkdtemp(join(tmpdir(), 'doctor-longpaths-'))
    isolatedHome = await mkdtemp(join(tmpdir(), 'doctor-git-home-'))
    const emptyGlobalConfig = join(isolatedHome, 'gitconfig')
    await writeFile(emptyGlobalConfig, '')
    // The developer's own global or system git config must not flip the result.
    const env = {
      ...process.env,
      GIT_CONFIG_GLOBAL: emptyGlobalConfig,
      GIT_CONFIG_NOSYSTEM: '1',
      HOME: isolatedHome
    }
    await execFileAsync('git', ['init', '-q'], { cwd: repoDir, env })
    if (value !== null) {
      await execFileAsync('git', ['config', 'core.longpaths', value], { cwd: repoDir, env })
    }
    const deps: EnvironmentDoctorDeps = {
      ...depsWith('win32', {}),
      run: async (program, args, options) => {
        try {
          const { stdout } = await execFileAsync(program, [...args], {
            cwd: options.cwd,
            env
          })
          return result(0, stdout)
        } catch (error) {
          const code = error instanceof Error && 'code' in error ? Number(error.code) : null
          return { code, stdout: '', stderr: '', timedOut: false }
        }
      }
    }
    const probe: GitCheckoutProbe = { kind: 'checkout', root: repoDir, commonDir: repoDir }
    return (await checkGit(probe, deps)).find((row) => row.id === 'git.longpaths')?.status
  }

  it.each(['TRUE', 'yes', '1', 'on'])('accepts %s as true', async (value) => {
    expect(await longpathRowFor(value)).toBeUndefined()
  })

  it.each(['false', 'no', '0'])('warns for %s', async (value) => {
    expect(await longpathRowFor(value)).toBe('warn')
  })

  it('warns when unset', async () => {
    expect(await longpathRowFor(null)).toBe('warn')
  })

  it("ignores a developer's own global core.longpaths", async () => {
    const globalConfig = join(await mkdtemp(join(tmpdir(), 'doctor-dev-config-')), 'gitconfig')
    await writeFile(globalConfig, '[core]\n\tlongpaths = true\n')
    vi.stubEnv('GIT_CONFIG_GLOBAL', globalConfig)
    expect(await longpathRowFor(null)).toBe('warn')
    await rm(join(globalConfig, '..'), { recursive: true, force: true })
  })
})
