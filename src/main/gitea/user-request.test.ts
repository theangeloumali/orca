import { afterEach, expect, it, vi } from 'vitest'

import { fetchGiteaUserResult } from './user-request'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('requests /user under a base URL with a trailing slash, sending the token', async () => {
  const requests: { url: string; headers: HeadersInit | undefined }[] = []
  vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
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
