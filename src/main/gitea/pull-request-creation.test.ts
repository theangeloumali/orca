import { afterEach, expect, it, vi } from 'vitest'

const { getGiteaRepoRef } = vi.hoisted(() => ({
  getGiteaRepoRef: vi.fn(async () => ({
    owner: 'team',
    repo: 'repo',
    apiBaseUrl: 'https://gitea.example/api/v1'
  }))
}))

vi.mock('./repository-ref', () => ({ getGiteaRepoRef }))

import { createGiteaPullRequest } from './pull-request-creation'

afterEach(() => {
  getGiteaRepoRef.mockClear()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const input = { provider: 'gitea', base: 'main', head: 'feature', title: 'A change' } as const

function stubFetch(createResponse: () => Response): void {
  vi.stubEnv('ORCA_GITEA_TOKEN', 'test-token')
  vi.stubGlobal('fetch', async (_input: string | URL, init?: RequestInit) =>
    init?.method === 'POST'
      ? createResponse()
      : Response.json([
          {
            number: 17,
            title: 'A change',
            state: 'open',
            html_url: 'https://gitea.example/team/repo/pulls/17',
            head: { ref: 'feature' }
          }
        ])
  )
}

it('reports the existing review when a successful create response is unreadable', async () => {
  stubFetch(
    () =>
      new Response('{"number":', {
        status: 201,
        headers: { 'content-type': 'application/json;charset=utf-8' }
      })
  )

  expect(await createGiteaPullRequest('/repo', input, 'local')).toMatchObject({
    ok: false,
    code: 'already_exists',
    existingReview: { number: 17, url: 'https://gitea.example/team/repo/pulls/17' }
  })
})

it('does not suggest creation completed when a success response is a non-JSON page', async () => {
  stubFetch(
    () =>
      new Response('<html>Sign in</html>', {
        status: 203,
        headers: { 'content-type': 'text/html' }
      })
  )

  expect(await createGiteaPullRequest('/repo', input, 'local')).toMatchObject({
    ok: false,
    code: 'unknown'
  })
})

it('posts under a trailing-slash base URL without doubling the slash', async () => {
  getGiteaRepoRef.mockResolvedValueOnce({
    owner: 'team',
    repo: 'repo',
    apiBaseUrl: 'https://gitea.example/api/v1/'
  })
  vi.stubEnv('ORCA_GITEA_TOKEN', 'test-token')
  const posts: { url: string; headers: HeadersInit | undefined }[] = []
  vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
    posts.push({ url: String(url), headers: init?.headers })
    return Response.json({
      number: 18,
      title: 'A change',
      state: 'open',
      html_url: 'https://gitea.example/team/repo/pulls/18',
      head: { ref: 'feature' }
    })
  })

  expect(await createGiteaPullRequest('/repo', input, 'local')).toMatchObject({
    ok: true,
    number: 18
  })
  expect(posts[0]).toEqual({
    url: 'https://gitea.example/api/v1/repos/team/repo/pulls',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    }
  })
})

it('reads the remote with the execution host git options, including the existing-PR lookup', async () => {
  stubFetch(
    () =>
      new Response('{"number":', {
        status: 201,
        headers: { 'content-type': 'application/json;charset=utf-8' }
      })
  )

  await createGiteaPullRequest('/repo', input, 'local', {
    localGitExecOptions: { wslDistro: 'Ubuntu' }
  })

  // The create read, the pre-lookup invalidation and the branch lookup each resolve the remote.
  expect(getGiteaRepoRef.mock.calls.length).toBeGreaterThanOrEqual(3)
  for (const call of getGiteaRepoRef.mock.calls) {
    expect(call).toEqual(['/repo', null, { wslDistro: 'Ubuntu' }])
  }
})
