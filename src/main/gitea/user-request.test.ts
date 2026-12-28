import { afterEach, expect, it, vi } from 'vitest'

import { fetchGiteaUserResult } from './user-request'

const { mainSessionFetch } = vi.hoisted(() => ({
  mainSessionFetch: vi.fn<typeof globalThis.fetch>()
}))
vi.mock('../network/main-session-fetch', () => ({ mainSessionFetch }))

afterEach(() => {
  vi.unstubAllGlobals()
  mainSessionFetch.mockReset()
})

it('requests /user under a base URL with a trailing slash, sending the token', async () => {
  const requests: { url: string; headers: HeadersInit | undefined }[] = []
  mainSessionFetch.mockImplementation(async (url, init) => {
    requests.push({ url: String(url), headers: init?.headers })
    return Response.json({ id: 1, login: 'dev' })
  })

  expect(await fetchGiteaUserResult('https://gitea.example/api/v1/', 'secret', 1000)).toEqual({
    ok: true,
    account: 'dev'
  })
  expect(requests).toEqual([
    {
      url: 'https://gitea.example/api/v1/user',
      headers: { Accept: 'application/json', Authorization: 'token secret' }
    }
  ])
})

// Verification must reach the server the way every other Gitea request does (Orca's proxy settings).
it('verifies through the app network session, never Node fetch', async () => {
  vi.stubGlobal('fetch', async () => {
    throw new TypeError('fetch failed')
  })
  mainSessionFetch.mockResolvedValue(Response.json({ id: 1, login: 'dev' }))

  expect(await fetchGiteaUserResult('https://gitea.example/api/v1', 'secret', 1000)).toEqual({
    ok: true,
    account: 'dev'
  })
})
