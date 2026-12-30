import { requestJsonAtBase, requestJsonPageAtBase, type GiteaRequestOptions } from './api-request'
import { noteGiteaTokenWorked } from './credential-store'
import type { GiteaRequestTarget } from './resolve-auth'

type TargetRequestOptions = Omit<GiteaRequestOptions, 'authConfig'>

function noteAnswer<T>(target: GiteaRequestTarget, answer: T | null): T | null {
  if (answer !== null && target.auth.token) {
    noteGiteaTokenWorked(target.auth.token)
  }
  return answer
}

export async function requestTargetJson<T>(
  target: GiteaRequestTarget,
  path: string,
  options: TargetRequestOptions = {},
  throwOnFailure = false
): Promise<T | null> {
  return noteAnswer(
    target,
    await requestJsonAtBase<T>(
      target.baseUrl,
      path,
      { ...options, authConfig: target.auth },
      throwOnFailure
    )
  )
}

export async function requestTargetJsonPage<T>(
  target: GiteaRequestTarget,
  path: string,
  options: TargetRequestOptions = {},
  throwOnFailure = false
): Promise<{ list: T[]; hasMore?: boolean } | null> {
  return noteAnswer(
    target,
    await requestJsonPageAtBase<T>(
      target.baseUrl,
      path,
      { ...options, authConfig: target.auth },
      throwOnFailure
    )
  )
}
