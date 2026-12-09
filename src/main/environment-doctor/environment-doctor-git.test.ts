import { describe, expect, it } from 'vitest'
import type {
  EnvironmentDoctorCommandResult,
  EnvironmentDoctorDeps
} from './environment-doctor-check'
import { checkGit, type GitCheckoutProbe } from './environment-doctor-git'

const CHECKOUT: GitCheckoutProbe = { kind: 'checkout', root: 'C:/repo', commonDir: 'C:/repo/.git' }
const WINDOWS_SSH = 'C:/Windows/System32/OpenSSH/ssh.exe'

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
      const key = args[0] === 'config' ? args[2] : undefined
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
