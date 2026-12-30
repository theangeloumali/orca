import { afterEach, describe, expect, it } from 'vitest'
import { setMainHttpClient } from '../network/http-client'
import { requestJsonAtBase } from './api-request'
import { fetchSendingGiteaToken } from './token-fetch'

const API_BASE_URL = 'https://gitea.example/api/v1'
const authConfig = { apiBaseUrl: API_BASE_URL, token: 'secret' }

type SentRequest = { url: string; authorization: string | null; method: string; body: unknown }

function serveRedirects(status: number, ...locations: string[]): SentRequest[] {
  const sent: SentRequest[] = []
  setMainHttpClient({
    proxySession: () => null,
    fetch: async (input, init) => {
      sent.push({
        url: String(input),
        authorization: new Headers(init?.headers).get('Authorization'),
        method: init?.method ?? 'GET',
        body: init?.body
      })
      const location = locations[sent.length - 1]
      return location
        ? new Response(null, { status, headers: { location } })
        : Response.json({ id: 1 })
    }
  })
  return sent
}

afterEach(() => setMainHttpClient(null))

it.each([
  'http://gitea.example/api/v1/user',
  'https://elsewhere.example/api/v1/user',
  'https://gitea.example:8443/api/v1/user'
])('never sends the token on a redirect to %s', async (location) => {
  const sent = serveRedirects(302, location)
  await requestJsonAtBase(API_BASE_URL, '/user', { authConfig })
  expect(sent.map(({ url, authorization }) => ({ url, authorization }))).toEqual([
    { url: `${API_BASE_URL}/user`, authorization: 'token secret' },
    { url: location, authorization: null }
  ])
})

it('keeps the token off a later hop that returns to the server from elsewhere', async () => {
  const sent = serveRedirects(302, 'https://elsewhere.example/hop', `${API_BASE_URL}/user`)
  await requestJsonAtBase(API_BASE_URL, '/user', { authConfig })
  expect(sent.map(({ authorization }) => authorization)).toEqual(['token secret', null, null])
})

it('follows a renamed repository on the same server with the token, method and body', async () => {
  const sent = serveRedirects(307, '/api/v1/repos/team/renamed/pulls')
  const response = await fetchSendingGiteaToken(
    new URL(`${API_BASE_URL}/repos/team/old/pulls`),
    { method: 'POST', headers: { Authorization: 'token secret' }, body: '{}' },
    API_BASE_URL
  )
  expect(response.ok).toBe(true)
  expect(sent[1]).toEqual({
    url: `${API_BASE_URL}/repos/team/renamed/pulls`,
    authorization: 'token secret',
    method: 'POST',
    body: '{}'
  })
})

describe('a server that shares its address with others', () => {
  const sharedBaseUrl = 'https://shared.example/gitea/api/v1'
  const sharedAuth = { apiBaseUrl: sharedBaseUrl, token: 'secret' }

  it.each([
    'https://shared.example/other/api/v1/user',
    'https://shared.example/gitea2/api/v1/user',
    'https://shared.example/user/login',
    'https://shared.example/gitea/..%2Fother/api/v1/user',
    'https://shared.example/gitea/%2e%2e%2Fother/api/v1/user',
    'https://shared.example/gitea/..%5Cother/api/v1/user',
    'https://shared.example/other/..%2Fgitea/api/v1/user',
    'https://shared.example/gitea%2Fapi/v1/user'
  ])('never sends the token on a redirect to %s', async (location) => {
    const sent = serveRedirects(302, location, `${sharedBaseUrl}/user`)
    await requestJsonAtBase(sharedBaseUrl, '/user', { authConfig: sharedAuth })
    expect(sent.map(({ authorization }) => authorization)).toEqual(['token secret', null, null])
  })

  it('keeps the token for a renamed repository, slashes in a branch name included', async () => {
    const sent = serveRedirects(307, '/gitea/api/v1/repos/team/new/pulls/main/team%3Afix%2Fa')
    await requestJsonAtBase(sharedBaseUrl, '/repos/team/old/pulls/main/team%3Afix%2Fa', {
      authConfig: sharedAuth
    })
    expect(sent.map(({ authorization }) => authorization)).toEqual(['token secret', 'token secret'])
    expect(sent[1]?.url).toBe(`${sharedBaseUrl}/repos/team/new/pulls/main/team%3Afix%2Fa`)
  })
})

it('gives up on a redirect loop', async () => {
  const sent = serveRedirects(302, ...Array.from({ length: 50 }, () => `${API_BASE_URL}/user`))
  await expect(requestJsonAtBase(API_BASE_URL, '/user', { authConfig }, true)).rejects.toThrow(
    'redirected too many times'
  )
  expect(sent.length).toBeLessThan(10)
})
