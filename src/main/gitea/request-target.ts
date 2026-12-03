import type { GiteaRepoRef } from './repository-ref'
import { requestJsonAtBase, type GiteaRequestOptions } from './api-request'
import {
  getGiteaAuthConfig,
  giteaApiBaseUrlForRepo,
  giteaAuthHeadersForBaseUrl,
  giteaEnvValue
} from './auth-config'
import { hasGiteaCredentialForRepo, resolveGiteaAuthForRepo } from './resolve-auth'
import { noteGiteaTokenWorked } from './credential-store'

export type GiteaRequestTarget = { baseUrl: string; token: string | null }

// Env token + Settings server URL (upstream flow); it sends the token only to that configured origin.
function settingsServerTarget(repo: GiteaRepoRef): GiteaRequestTarget {
  const baseUrl = giteaApiBaseUrlForRepo(repo)
  const config = getGiteaAuthConfig()
  const sendsToken = Object.keys(giteaAuthHeadersForBaseUrl(baseUrl, config)).length > 0
  return { baseUrl, token: sendsToken ? config.token : null }
}

// A fork credential decides the server and token; the Settings URL only serves repos it leaves unset.
export async function resolveGiteaRequestTarget(repo: GiteaRepoRef): Promise<GiteaRequestTarget> {
  const auth = await resolveGiteaAuthForRepo(repo)
  // An env base URL is the fork's explicit per-repo scope: never widen it to the Settings URL.
  return auth.token || giteaEnvValue('ORCA_GITEA_API_BASE_URL')
    ? { baseUrl: auth.apiBaseUrl ?? repo.apiBaseUrl, token: auth.token }
    : settingsServerTarget(repo)
}

/** Metadata-only check, so sidebar eligibility never prompts the keychain. */
export async function hasGiteaRequestCredential(repo: GiteaRepoRef): Promise<boolean> {
  return (
    (await hasGiteaCredentialForRepo(repo)) ||
    (!giteaEnvValue('ORCA_GITEA_API_BASE_URL') && settingsServerTarget(repo).token !== null)
  )
}

export async function requestJsonAtTarget<T>(
  target: GiteaRequestTarget,
  path: string,
  options: GiteaRequestOptions = {},
  throwOnFailure = false
): Promise<T | null> {
  const result = await requestJsonAtBase<T>(
    target.baseUrl,
    target.token,
    path,
    options,
    throwOnFailure
  )
  if (result !== null && target.token) {
    noteGiteaTokenWorked(target.token)
  }
  return result
}

export async function requestJson<T>(
  repo: GiteaRepoRef,
  path: string,
  options: GiteaRequestOptions = {},
  throwOnFailure = false
): Promise<T | null> {
  return requestJsonAtTarget<T>(
    await resolveGiteaRequestTarget(repo),
    path,
    options,
    throwOnFailure
  )
}
