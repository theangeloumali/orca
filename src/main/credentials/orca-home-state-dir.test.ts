import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

describe('getOrcaHomeStateDir', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("is prod's ~/.orca outside Orca Dev", async () => {
    const { getOrcaHomeStateDir } = await import('./orca-home-state-dir')
    expect(getOrcaHomeStateDir('/Users/me')).toBe(join('/Users/me', '.orca'))
  })

  it('is ~/.orca-dev-app in Orca Dev', async () => {
    vi.stubGlobal('ORCA_FORK_DEV_APP', true)
    vi.resetModules()
    const { getOrcaHomeStateDir } = await import('./orca-home-state-dir')
    expect(getOrcaHomeStateDir('/Users/me')).toBe(join('/Users/me', '.orca-dev-app'))
  })

  it("keeps Orca Dev's speech key out of prod's store", async () => {
    vi.stubGlobal('ORCA_FORK_DEV_APP', true)
    vi.resetModules()
    const { getOpenAiKeyPath } = await import('../speech/openai-api-key-store')
    expect(getOpenAiKeyPath()).toBe(join(homedir(), '.orca-dev-app', 'openai-speech-token.enc'))
  })

  it("keeps Orca Dev's bot tool credentials out of prod's store", async () => {
    vi.stubGlobal('ORCA_FORK_DEV_APP', true)
    vi.resetModules()
    const { botToolCredentialsPath } = await import('../bots/tools/bot-tool-credentials')
    expect(botToolCredentialsPath('/repo/bot')).toMatch(
      new RegExp(
        `^${join(homedir(), '.orca-dev-app', 'bot-tool-credentials')}/[0-9a-f]{32}\\.json$`
      )
    )
  })

  it("seals old plaintext keys in Orca Dev's own folder", async () => {
    const readRoot = async () =>
      (
        await import('../orcad/credentials/orcad-plaintext-credential-migration')
      ).orcadCredentialRoot()
    expect(await readRoot()).toBe(join(homedir(), '.orca'))
    vi.stubGlobal('ORCA_FORK_DEV_APP', true)
    vi.resetModules()
    expect(await readRoot()).toBe(join(homedir(), '.orca-dev-app'))
  })

  it("keeps Orca Dev's keybindings beside its own state", async () => {
    vi.stubGlobal('ORCA_FORK_DEV_APP', true)
    vi.resetModules()
    const { getUserKeybindingsPath } = await import('../keybindings/keybinding-file')
    expect(getUserKeybindingsPath('/Users/me')).toBe(
      join('/Users/me', '.orca-dev-app', 'keybindings.json')
    )
  })

  it.each([
    [
      'GLM key',
      'zcode-plan-api-key.enc',
      async () => (await import('../zcode/zcode-plan-api-key-store')).getZcodePlanApiKeyPath()
    ],
    [
      'MiniMax cookie',
      'minimax-session-cookie.enc',
      async () => (await import('../minimax/minimax-cookie-store')).getMiniMaxCookiePath()
    ],
    [
      'DeepSeek key',
      'deepseek-api-key.enc',
      async () =>
        (await import('../deepseek/deepseek-api-key-store')).deepSeekApiKeyEnvelopeFile().path
    ],
    [
      'Bitbucket login',
      'bitbucket-credential.enc',
      async () => (await import('../bitbucket/credential-store')).getSecretPath()
    ],
    [
      'Jira tokens',
      'jira-tokens',
      async () => (await import('../jira/site-credential-store')).getTokenDir()
    ],
    [
      'Linear workspaces',
      'linear-workspaces.json',
      async () =>
        (await import('../linear/accounts/linear-credential-paths')).getWorkspaceFilePath()
    ],
    [
      'Linear tokens',
      'linear-tokens',
      async () =>
        (await import('../linear/accounts/linear-credential-paths')).getWorkspaceTokenDir()
    ],
    [
      'old Linear token',
      'linear-token.enc',
      async () =>
        (await import('../linear/accounts/linear-credential-paths')).getWorkspaceTokenPath('legacy')
    ]
  ])("keeps Orca Dev's %s out of prod's store", async (_name, fileName, storedPath) => {
    expect(await storedPath()).toBe(join(homedir(), '.orca', fileName))
    vi.stubGlobal('ORCA_FORK_DEV_APP', true)
    vi.resetModules()
    expect(await storedPath()).toBe(join(homedir(), '.orca-dev-app', fileName))
  })

  it("saves a Jira site in Orca Dev without creating prod's folder", async () => {
    const home = mkdtempSync(join(tmpdir(), 'orca-dev-home-'))
    vi.stubEnv('HOME', home)
    vi.stubEnv('USERPROFILE', home)
    vi.stubGlobal('ORCA_FORK_DEV_APP', true)
    vi.resetModules()
    try {
      const { writeSiteFile } = await import('../jira/site-credential-store')
      await writeSiteFile({ version: 1, activeSiteId: null, selectedSiteId: null, sites: [] })
      expect(existsSync(join(home, '.orca-dev-app', 'jira-sites.json'))).toBe(true)
      expect(existsSync(join(home, '.orca'))).toBe(false)
      if (process.platform !== 'win32') {
        expect(statSync(join(home, '.orca-dev-app')).mode & 0o777).toBe(0o700)
      }
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })
})
