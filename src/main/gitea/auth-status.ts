import { requestJsonAtBase } from './api-request'
import {
  getStoredGiteaCredentialError,
  getStoredGiteaMetadata,
  hasStoredGiteaCredential,
  loadStoredGiteaSecret,
  noteGiteaTokenWorked
} from './credential-store'
import { getGiteaAuthConfig, type GiteaAuthConfig } from './auth-config'
import { getEnvGiteaAuthConfig, hasEnvGiteaAuth } from './resolve-auth'
import { fetchGiteaUserResult } from './user-request'

const PROBE_TIMEOUT_MS = 4000

export type GiteaAuthStatus = {
  configured: boolean
  authenticated: boolean
  account: string | null
  baseUrl: string | null
  tokenConfigured: boolean
}

async function environmentAuthStatus(config: GiteaAuthConfig): Promise<GiteaAuthStatus> {
  const tokenConfigured = config.token !== null
  // Without a base URL (env or Settings) the env token has no server it may be sent to.
  if (!config.apiBaseUrl) {
    return {
      configured: false,
      authenticated: false,
      account: null,
      baseUrl: null,
      tokenConfigured
    }
  }
  if (!config.token) {
    const version = await requestJsonAtBase<{ version?: string }>(
      config.apiBaseUrl,
      null,
      '/version',
      { timeoutMs: PROBE_TIMEOUT_MS }
    )
    return {
      configured: version !== null,
      authenticated: false,
      account: null,
      baseUrl: config.apiBaseUrl,
      tokenConfigured
    }
  }
  const user = await fetchGiteaUserResult(config.apiBaseUrl, config.token, PROBE_TIMEOUT_MS)
  return {
    configured: true,
    authenticated: user.ok,
    account: user.ok ? user.account : null,
    baseUrl: config.apiBaseUrl,
    tokenConfigured
  }
}

async function storedAuthStatus(): Promise<GiteaAuthStatus> {
  const metadata = await getStoredGiteaMetadata()
  if (!metadata || !(await hasStoredGiteaCredential())) {
    return {
      configured: false,
      authenticated: false,
      account: null,
      baseUrl: null,
      tokenConfigured: false
    }
  }
  // Preflight must not prompt for the keychain: probe only a token already in memory.
  const secret = await loadStoredGiteaSecret()
  const user = secret
    ? await fetchGiteaUserResult(secret.baseUrl, secret.token, PROBE_TIMEOUT_MS)
    : null
  if (secret && user?.ok) {
    noteGiteaTokenWorked(secret.token)
  }
  return {
    configured: true,
    authenticated: user?.ok ?? getStoredGiteaCredentialError() === null,
    account: (user?.ok ? user.account : null) ?? metadata.account,
    baseUrl: metadata.baseUrl,
    tokenConfigured: true
  }
}

export function getGiteaAuthStatus(): Promise<GiteaAuthStatus> {
  const env = getEnvGiteaAuthConfig()
  // getGiteaAuthConfig adds the Settings server URL, the same one request-target sends the env token to.
  return hasEnvGiteaAuth(env) ? environmentAuthStatus(getGiteaAuthConfig()) : storedAuthStatus()
}
