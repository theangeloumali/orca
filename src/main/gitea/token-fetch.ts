import { cancelUnreadResponseBody } from '../lib/unread-response-body'
import { mainSessionFetch } from '../network/main-session-fetch'

const MAX_REDIRECTS = 5
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])
const METHOD_KEEPING_REDIRECT_STATUSES = new Set([307, 308])

function withoutAuthorization(init: RequestInit): RequestInit {
  const headers = new Headers(init.headers)
  headers.delete('Authorization')
  return { ...init, headers }
}

export async function fetchSendingGiteaToken(url: URL, init: RequestInit = {}): Promise<Response> {
  if (!new Headers(init.headers).has('Authorization')) {
    return mainSessionFetch(url, init)
  }
  let target = url
  let request = init
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const response = await mainSessionFetch(target, { ...request, redirect: 'manual' })
    const location = response.headers.get('location')
    if (!REDIRECT_STATUSES.has(response.status) || location === null) {
      return response
    }
    await cancelUnreadResponseBody(response)
    const next = new URL(location, target)
    if (next.origin !== target.origin) {
      request = withoutAuthorization(request)
    }
    if (!METHOD_KEEPING_REDIRECT_STATUSES.has(response.status)) {
      request = { ...request, method: 'GET', body: undefined }
    }
    target = next
  }
  throw new Error('Gitea redirected too many times')
}
