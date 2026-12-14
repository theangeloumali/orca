import {
  getGiteaAuthConfig,
  giteaApiBaseUrlForRepo,
  giteaAuthHeadersForBaseUrl,
  giteaEnvValue,
  normalizeGiteaApiBaseUrl,
  type GiteaAuthConfig
} from './auth-config'
import {
  getStoredGiteaMetadata,
  hasStoredGiteaCredential,
  loadStoredGiteaSecret
} from './credential-store'
import type { GiteaRepoRef } from './repository-ref'

export function getEnvGiteaAuthConfig(): GiteaAuthConfig {
  const apiBaseUrl = giteaEnvValue('ORCA_GITEA_API_BASE_URL')
  return {
    apiBaseUrl: apiBaseUrl ? normalizeGiteaApiBaseUrl(apiBaseUrl) : null,
    token: giteaEnvValue('ORCA_GITEA_TOKEN')
  }
}

export function hasEnvGiteaAuth(config: GiteaAuthConfig): boolean {
  return config.apiBaseUrl !== null || config.token !== null
}

const NO_AUTH: GiteaAuthConfig = { apiBaseUrl: null, token: null }

type GiteaRepoServer = Pick<GiteaRepoRef, 'apiBaseUrl' | 'sshHostname'> &
  Partial<Pick<GiteaRepoRef, 'explicitHttpRemote'>>

export type GiteaRequestTarget = { baseUrl: string; auth: GiteaAuthConfig }

// URL.origin lowercases the host and drops default ports, so it compares scheme + host + port.
function urlPart(url: string, part: 'origin' | 'hostname'): string | null {
  try {
    return new URL(url)[part]
  } catch {
    return null
  }
}

// An SSH remote's port is the SSH port, so only its hostname can identify the API server.
function servesRepo(baseUrl: string, repo: GiteaRepoServer): boolean {
  if (repo.sshHostname !== null) {
    return urlPart(baseUrl, 'hostname') === repo.sshHostname
  }
  const configured = urlPart(baseUrl, 'origin')
  return configured !== null && configured === urlPart(repo.apiBaseUrl, 'origin')
}

// getGiteaAuthConfig includes the Settings server URL, so an env token can pair with it.
function envRequestTarget(repo: GiteaRepoServer): GiteaRequestTarget {
  const config = getGiteaAuthConfig()
  const auth = config.apiBaseUrl && servesRepo(config.apiBaseUrl, repo) ? config : NO_AUTH
  // Upstream sends every repo to an env base URL; the fork only sends the repos it serves.
  const baseUrl =
    giteaEnvValue('ORCA_GITEA_API_BASE_URL') !== null
      ? (auth.apiBaseUrl ?? repo.apiBaseUrl)
      : giteaApiBaseUrlForRepo(repo)
  return { baseUrl, auth }
}

async function storedAuthForRepo(repo: GiteaRepoServer): Promise<GiteaAuthConfig> {
  const metadata = await getStoredGiteaMetadata()
  if (!metadata || !servesRepo(metadata.baseUrl, repo)) {
    return NO_AUTH
  }
  try {
    const secret = await loadStoredGiteaSecret({ force: true })
    return secret && servesRepo(secret.baseUrl, repo)
      ? { apiBaseUrl: secret.baseUrl, token: secret.token }
      : NO_AUTH
  } catch {
    // An undecryptable token still leaves public repositories readable.
    return NO_AUTH
  }
}

function isEnvGiteaAuthConfigured(): boolean {
  return hasEnvGiteaAuth(getEnvGiteaAuthConfig())
}

/** Env vars win over the saved credential; either is used only for the server it was configured for. */
export async function resolveGiteaRequestForRepo(
  repo: GiteaRepoServer
): Promise<GiteaRequestTarget> {
  if (isEnvGiteaAuthConfigured()) {
    return envRequestTarget(repo)
  }
  const auth = await storedAuthForRepo(repo)
  // An explicit HTTP remote names its own API path; the saved server only lends its token.
  const baseUrl =
    repo.explicitHttpRemote || auth.apiBaseUrl === null
      ? giteaApiBaseUrlForRepo(repo)
      : auth.apiBaseUrl
  return { baseUrl, auth }
}

// Same rule as resolveGiteaRequestForRepo, but reads metadata only so it never prompts the keychain.
export async function hasGiteaCredentialForRepo(repo: GiteaRepoServer): Promise<boolean> {
  if (isEnvGiteaAuthConfigured()) {
    const { baseUrl, auth } = envRequestTarget(repo)
    return Object.keys(giteaAuthHeadersForBaseUrl(baseUrl, auth)).length > 0
  }
  const metadata = await getStoredGiteaMetadata()
  return metadata !== null && servesRepo(metadata.baseUrl, repo) && hasStoredGiteaCredential()
}
