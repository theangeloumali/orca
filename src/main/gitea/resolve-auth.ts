import {
  getGiteaAuthConfig,
  giteaApiBaseUrlForRepo,
  giteaAuthHeadersForBaseUrl,
  hasEnvGiteaAuth,
  isTokenAllowedForBaseUrl,
  type GiteaAuthConfig
} from './auth-config'
import {
  getStoredGiteaMetadata,
  hasStoredGiteaCredential,
  loadStoredGiteaSecret
} from './credential-store'
import type { GiteaRepoRef } from './repository-ref'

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
    const hostname = urlPart(baseUrl, 'hostname')
    return (
      hostname !== null &&
      (hostname === repo.sshHostname || hostname === urlPart(repo.apiBaseUrl, 'hostname'))
    )
  }
  const configured = urlPart(baseUrl, 'origin')
  return configured !== null && configured === urlPart(repo.apiBaseUrl, 'origin')
}

async function envRequestTarget(
  repo: GiteaRepoServer,
  config: GiteaAuthConfig
): Promise<GiteaRequestTarget> {
  const routed = await giteaApiBaseUrlForRepo(repo)
  // Upstream sends every repo to an env base URL; the fork only sends the repos it serves.
  const baseUrl = servesRepo(routed, repo) ? routed : repo.apiBaseUrl
  const isServedByConfig =
    config.apiBaseUrl !== null &&
    servesRepo(config.apiBaseUrl, repo) &&
    isTokenAllowedForBaseUrl(baseUrl, config.apiBaseUrl)
  return { baseUrl, auth: isServedByConfig ? config : NO_AUTH }
}

// An explicit HTTP remote names its own API path; the saved server only lends its token.
async function baseUrlOnSavedServer(
  repo: GiteaRepoServer,
  savedBaseUrl: string
): Promise<string | null> {
  if (!servesRepo(savedBaseUrl, repo)) {
    return null
  }
  const baseUrl = repo.explicitHttpRemote ? await giteaApiBaseUrlForRepo(repo) : savedBaseUrl
  return isTokenAllowedForBaseUrl(baseUrl, savedBaseUrl) ? baseUrl : null
}

async function storedRequestTarget(repo: GiteaRepoServer): Promise<GiteaRequestTarget | null> {
  const metadata = await getStoredGiteaMetadata()
  if (!metadata || (await baseUrlOnSavedServer(repo, metadata.baseUrl)) === null) {
    return null
  }
  try {
    const secret = await loadStoredGiteaSecret({ force: true })
    const baseUrl = secret && (await baseUrlOnSavedServer(repo, secret.baseUrl))
    return secret && baseUrl
      ? { baseUrl, auth: { apiBaseUrl: secret.baseUrl, token: secret.token } }
      : null
  } catch {
    // An undecryptable token still leaves public repositories readable.
    return null
  }
}

/** Env vars win over the saved credential; either is used only for the server it was configured for. */
export async function resolveGiteaRequestForRepo(
  repo: GiteaRepoServer
): Promise<GiteaRequestTarget> {
  const config = await getGiteaAuthConfig()
  if (hasEnvGiteaAuth(config)) {
    return envRequestTarget(repo, config)
  }
  return (
    (await storedRequestTarget(repo)) ?? {
      baseUrl: await giteaApiBaseUrlForRepo(repo),
      auth: NO_AUTH
    }
  )
}

// Same rule as resolveGiteaRequestForRepo, but reads metadata only so it never prompts the keychain.
export async function hasGiteaCredentialForRepo(repo: GiteaRepoServer): Promise<boolean> {
  const config = await getGiteaAuthConfig()
  if (hasEnvGiteaAuth(config)) {
    const { baseUrl, auth } = await envRequestTarget(repo, config)
    return Object.keys(giteaAuthHeadersForBaseUrl(baseUrl, auth)).length > 0
  }
  const metadata = await getStoredGiteaMetadata()
  return (
    metadata !== null &&
    (await baseUrlOnSavedServer(repo, metadata.baseUrl)) !== null &&
    (await hasStoredGiteaCredential())
  )
}
