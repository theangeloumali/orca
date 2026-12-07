import { requestJsonAtBase } from './api-request'
import { getGiteaAuthConfig, isAllowedTokenTransport, type GiteaAuthConfig } from './auth-config'
import {
  getStoredGiteaCredentialError,
  getStoredGiteaMetadata,
  hasStoredGiteaCredential,
  loadStoredGiteaSecret,
  noteGiteaTokenWorked
} from './credential-store'
import { getEnvGiteaAuthConfig, hasEnvGiteaAuth } from './resolve-auth'
import { fetchGiteaUserResult } from './user-request'

const PROBE_TIMEOUT_MS = 4000

export type GiteaAuthStatus = {
  configured: boolean
  authenticated: boolean
  account: string | null
  baseUrl: string | null
  baseUrlFromEnv?: boolean
  tokenConfigured: boolean
  /** An env token is withheld from a plain-http server that is not this machine. */
  tokenRefusedReason?: 'plain-http'
}

async function environmentAuthStatus(config: GiteaAuthConfig): Promise<GiteaAuthStatus> {
  const tokenConfigured = config.token !== null
  // Without a base URL the env token has no server it may be sent to.
  if (!config.apiBaseUrl) {
    return {
      configured: false,
      authenticated: false,
      account: null,
      baseUrl: null,
      tokenConfigured
    }
  }
  if (config.token && !isAllowedTokenTransport(new URL(config.apiBaseUrl))) {
    return {
      configured: false,
      authenticated: false,
      account: null,
      baseUrl: config.apiBaseUrl,
      tokenConfigured,
      tokenRefusedReason: 'plain-http'
    }
  }
  if (!config.token) {
    const version = await requestJsonAtBase<{ version?: string }>(config.apiBaseUrl, '/version', {
      timeoutMs: PROBE_TIMEOUT_MS
    })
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

async function resolveGiteaAuthStatus(): Promise<GiteaAuthStatus> {
  // getGiteaAuthConfig adds the Settings server URL, which an env token may pair with.
  if (hasEnvGiteaAuth(getEnvGiteaAuthConfig())) {
    return environmentAuthStatus(getGiteaAuthConfig())
  }
  const stored = await storedAuthStatus()
  const settings = getGiteaAuthConfig()
  // A Settings server URL with no saved token still reports whether the server answers.
  return stored.configured || !settings.apiBaseUrl ? stored : environmentAuthStatus(settings)
}

export async function getGiteaAuthStatus(): Promise<GiteaAuthStatus> {
  const status = await resolveGiteaAuthStatus()
  // Lets Settings show that ORCA_GITEA_API_BASE_URL overrides the saved server URL.
  return { ...status, baseUrlFromEnv: getGiteaAuthConfig().apiBaseUrlFromEnv === true }
}
