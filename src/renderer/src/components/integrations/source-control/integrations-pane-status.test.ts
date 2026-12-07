import { describe, expect, it } from 'vitest'
import type { PreflightStatus } from '../../../../../preload/api/preflight/preflight-api'
import { getPreflightIntegrationStatuses } from './integrations-pane-status'

function preflightWithGitea(gitea: PreflightStatus['gitea']): PreflightStatus {
  return {
    git: { installed: true },
    gh: { installed: true, authenticated: true },
    gitea
  }
}

describe('getPreflightIntegrationStatuses gitea token refusal', () => {
  it('passes on why the host withheld the env token', () => {
    const statuses = getPreflightIntegrationStatuses(
      preflightWithGitea({
        configured: false,
        authenticated: false,
        account: null,
        baseUrl: 'http://git.example.test/api/v1',
        tokenConfigured: true,
        tokenRefusedReason: 'plain-http'
      }),
      new Set()
    )
    expect(statuses.giteaTokenRefusedReason).toBe('plain-http')
  })

  it('reports no refusal for a usable token, a missing report and the checking state', () => {
    const usable = preflightWithGitea({
      configured: true,
      authenticated: true,
      account: 'angelo',
      baseUrl: 'https://git.example.test/api/v1',
      tokenConfigured: true
    })
    expect(getPreflightIntegrationStatuses(usable, new Set()).giteaTokenRefusedReason).toBeNull()
    expect(
      getPreflightIntegrationStatuses(preflightWithGitea(undefined), new Set())
        .giteaTokenRefusedReason
    ).toBeNull()
    expect(getPreflightIntegrationStatuses(null, new Set()).giteaTokenRefusedReason).toBeNull()
  })
})
