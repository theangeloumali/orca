import type * as credentialStore from './credential-store'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getGiteaAuthConfig,
  giteaApiBaseUrlForRepo,
  giteaAuthHeadersForBaseUrl,
  setGiteaApiBaseUrlResolver
} from './auth-config'
import { getGiteaAuthStatus } from './client'
import { normalizeGiteaApiBaseUrlSetting } from '#shared/source-control/gitea-settings'
import { reconcileSourceControlSettingsUpdate } from '../persistence/applying-settings/source-control-settings'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import { getDefaultSettings } from '#shared/orca-profiles/constants'

// A developer's real stored Gitea credential must not leak into the status assertions.
vi.mock('../shell-environment/login-shell-environment', () => ({
  captureLoginShellEnvironment: async () => ({ env: process.env })
}))
vi.mock('./credential-store', async (importOriginal) => ({
  ...(await importOriginal<typeof credentialStore>()),
  getStoredGiteaMetadata: async () => null
}))

describe('Gitea auth config and settings validation (STA-21665, STA-21666)', () => {
  afterEach(() => {
    setGiteaApiBaseUrlResolver(null)
    vi.unstubAllEnvs()
  })

  it('guards non-string resolver values without throwing in getGiteaAuthConfig, giteaApiBaseUrlForRepo, and getGiteaAuthStatus', async () => {
    vi.stubEnv('ORCA_GITEA_API_BASE_URL', '')
    vi.stubEnv('ORCA_GITEA_TOKEN', '')
    for (const invalidValue of [123, true, {}, ['https://git.example.com']]) {
      setGiteaApiBaseUrlResolver(() => invalidValue)
      expect(await getGiteaAuthConfig()).toEqual({
        apiBaseUrl: null,
        apiBaseUrlFromEnv: false,
        token: null
      })
      expect(await giteaApiBaseUrlForRepo({ apiBaseUrl: 'https://git.example.com/api/v1' })).toBe(
        'https://git.example.com/api/v1'
      )
      await expect(getGiteaAuthStatus()).resolves.toEqual({
        configured: false,
        authenticated: false,
        account: null,
        baseUrl: null,
        baseUrlFromEnv: false,
        tokenConfigured: false
      })
    }
  })

  it('reports baseUrlFromEnv accurately when ORCA_GITEA_API_BASE_URL overrides settings', async () => {
    vi.stubEnv('ORCA_GITEA_TOKEN', '')
    vi.stubEnv('ORCA_GITEA_API_BASE_URL', 'not-a-url')
    setGiteaApiBaseUrlResolver(() => 'https://settings.example.com')

    expect(await getGiteaAuthConfig()).toEqual({
      apiBaseUrl: null,
      apiBaseUrlFromEnv: true,
      token: null
    })
    await expect(getGiteaAuthStatus()).resolves.toMatchObject({
      configured: false,
      baseUrl: null,
      baseUrlFromEnv: true
    })
  })

  describe('env token transport', () => {
    const headersFor = async (savedUrl: string) => {
      vi.stubEnv('ORCA_GITEA_TOKEN', 'fake-env-token')
      vi.stubEnv('ORCA_GITEA_API_BASE_URL', '')
      setGiteaApiBaseUrlResolver(() => savedUrl)
      return giteaAuthHeadersForBaseUrl(`${savedUrl}/api/v1`, await getGiteaAuthConfig())
    }

    it.each([
      'https://git.example.com',
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://[::1]:3000'
    ])('sends the env token to %s', async (savedUrl) => {
      expect(await headersFor(savedUrl)).toEqual({ Authorization: 'token fake-env-token' })
    })

    it.each(['http://git.example.com', 'http://192.168.1.20:3000'])(
      'never sends the env token to %s',
      async (savedUrl) => {
        expect(await headersFor(savedUrl)).toEqual({})
      }
    )

    it('reports why the env token is not used for a plain-http remote server', async () => {
      const fetchMock = vi.fn(async () => new Response('{}', { status: 401 }))
      vi.stubGlobal('fetch', fetchMock)
      vi.stubEnv('ORCA_GITEA_TOKEN', 'fake-env-token')
      vi.stubEnv('ORCA_GITEA_API_BASE_URL', '')
      setGiteaApiBaseUrlResolver(() => 'http://git.example.com')
      await expect(getGiteaAuthStatus()).resolves.toMatchObject({
        configured: false,
        authenticated: false,
        tokenConfigured: true,
        tokenRefusedReason: 'plain-http'
      })
      expect(fetchMock).not.toHaveBeenCalled()
      vi.unstubAllGlobals()
    })
  })

  it('normalizes valid and invalid persisted giteaApiBaseUrl values', () => {
    expect(normalizeGiteaApiBaseUrlSetting('  https://git.company.com/sub/  ')).toBe(
      'https://git.company.com/sub'
    )
    expect(normalizeGiteaApiBaseUrlSetting('http://localhost:3000/')).toBe('http://localhost:3000')
    expect(normalizeGiteaApiBaseUrlSetting('')).toBeNull()
    expect(normalizeGiteaApiBaseUrlSetting(null)).toBeNull()
    expect(normalizeGiteaApiBaseUrlSetting(42)).toBeNull()
    expect(normalizeGiteaApiBaseUrlSetting({ url: 'https://git.company.com' })).toBeNull()
    expect(normalizeGiteaApiBaseUrlSetting('javascript:alert(1)')).toBeNull()
    expect(normalizeGiteaApiBaseUrlSetting('https://user:pass@git.company.com')).toBeNull()

    const updates: Partial<GlobalSettings> = {}
    // A renderer or older client can send any JSON value, whatever the declared type says.
    Reflect.set(updates, 'giteaApiBaseUrl', 123)
    reconcileSourceControlSettingsUpdate(getDefaultSettings('/home/orca'), updates)
    expect(updates.giteaApiBaseUrl).toBeNull()
  })
})
