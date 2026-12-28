// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GiteaConnectionStatus } from '#shared/gitea/gitea-credentials'

type GiteaPreflight = {
  giteaStatus: string
  giteaBaseUrl: string | null
  giteaTokenConfigured: boolean
  giteaTokenRefusedReason: 'plain-http' | null
}

const preflight = vi.hoisted((): GiteaPreflight => ({
  giteaStatus: 'configured',
  giteaBaseUrl: null,
  giteaTokenConfigured: false,
  giteaTokenRefusedReason: null
}))
vi.mock('./source-control-preflight-card-status', () => ({
  usePreflightCardStatuses: () => ({
    statuses: {
      giteaStatus: preflight.giteaStatus,
      giteaAccount: null,
      giteaBaseUrl: preflight.giteaBaseUrl,
      giteaTokenConfigured: preflight.giteaTokenConfigured,
      giteaBaseUrlFromEnv: false,
      giteaTokenRefusedReason: preflight.giteaTokenRefusedReason
    },
    unavailable: false,
    host: { target: { kind: 'local' } },
    refresh: () => {}
  })
}))

const { GiteaIntegrationCard } = await import('./gitea-integration-card')

const STORED: GiteaConnectionStatus = {
  configured: true,
  source: 'stored',
  credentialProtection: 'sealed',
  account: 'angelo',
  baseUrl: 'https://git.example.test/api/v1',
  credentialError: null,
  checkedSinceRestart: true
}
const ENV_TOKEN_ONLY: GiteaConnectionStatus = {
  ...STORED,
  source: 'environment',
  credentialProtection: null,
  account: null,
  baseUrl: null
}
const DECRYPT_ERROR = 'Gitea credentials could not be decrypted.'

const status = vi.fn()
const disconnect = vi.fn()

beforeEach(() => {
  preflight.giteaStatus = 'configured'
  preflight.giteaBaseUrl = null
  preflight.giteaTokenConfigured = false
  preflight.giteaTokenRefusedReason = null
  status.mockReset()
  disconnect.mockReset()
  disconnect.mockResolvedValue(undefined)
  Reflect.set(window, 'api', { gitea: { status, disconnect, connect: vi.fn() } })
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(window, 'api')
  Reflect.deleteProperty(window, '__ORCA_WEB_CLIENT__')
})

describe('GiteaIntegrationCard', () => {
  // Web clients get a fallback window.api whose gitea namespace exists but cannot reach the desktop.
  it('points web clients at the desktop app even though a fallback bridge exists', async () => {
    Reflect.set(window, '__ORCA_WEB_CLIENT__', true)
    render(<GiteaIntegrationCard />)
    expect(await screen.findByText('Connect Gitea / Forgejo from the desktop app')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull()
    expect(status).not.toHaveBeenCalled()
  })

  it('reads the connection through the desktop bridge in the Electron app', async () => {
    status.mockResolvedValue(STORED)
    render(<GiteaIntegrationCard />)
    expect(await screen.findByRole('button', { name: 'Disconnect Gitea / Forgejo' })).toBeTruthy()
    expect(status).toHaveBeenCalled()
    expect(screen.queryByText('Connect Gitea / Forgejo from the desktop app')).toBeNull()
  })

  it('shows a decryption error and still offers Disconnect', async () => {
    preflight.giteaStatus = 'not-authenticated'
    status.mockResolvedValue({
      ...STORED,
      credentialError: DECRYPT_ERROR,
      checkedSinceRestart: false
    })
    render(<GiteaIntegrationCard />)
    expect(await screen.findByText(DECRYPT_ERROR)).toBeTruthy()
    expect(screen.queryByText('Saved · not checked since restart')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect Gitea / Forgejo' }))
    await waitFor(() => expect(disconnect).toHaveBeenCalledTimes(1))
  })

  it('says the saved token is unchecked until a request succeeds', async () => {
    status.mockResolvedValue({ ...STORED, checkedSinceRestart: false })
    render(<GiteaIntegrationCard />)
    expect(await screen.findByText('Saved · not checked since restart')).toBeTruthy()
  })

  it('drops the unchecked note once the token has worked', async () => {
    status.mockResolvedValue(STORED)
    render(<GiteaIntegrationCard />)
    expect(await screen.findByRole('button', { name: 'Disconnect Gitea / Forgejo' })).toBeTruthy()
    expect(screen.queryByText('Saved · not checked since restart')).toBeNull()
  })

  describe('refused env token', () => {
    const REFUSED_LINE = /won.t send your Gitea token over http to a remote server/

    it('says why the env token is not used over plain http', async () => {
      preflight.giteaStatus = 'not-configured'
      preflight.giteaTokenConfigured = true
      preflight.giteaTokenRefusedReason = 'plain-http'
      status.mockResolvedValue({ ...ENV_TOKEN_ONLY, baseUrl: 'http://git.example.test/api/v1' })
      render(<GiteaIntegrationCard />)
      expect(await screen.findByText(REFUSED_LINE)).toBeTruthy()
    })

    it('stays quiet when the token was not refused', async () => {
      preflight.giteaStatus = 'not-configured'
      status.mockResolvedValue(ENV_TOKEN_ONLY)
      render(<GiteaIntegrationCard />)
      expect(await screen.findByLabelText('Gitea server URL')).toBeTruthy()
      expect(screen.queryByText(REFUSED_LINE)).toBeNull()
    })
  })

  describe('server URL field', () => {
    it('shows for an env token without an env base URL', async () => {
      preflight.giteaStatus = 'not-configured'
      status.mockResolvedValue(ENV_TOKEN_ONLY)
      render(<GiteaIntegrationCard />)
      expect(await screen.findByLabelText('Gitea server URL')).toBeTruthy()
    })

    // A web client cannot read the connection, so the host's preflight is the only signal.
    describe('on a web client', () => {
      beforeEach(() => {
        Reflect.set(window, '__ORCA_WEB_CLIENT__', true)
        preflight.giteaStatus = 'not-configured'
      })

      it('asks for a server URL when preflight reports an env token without one', async () => {
        preflight.giteaTokenConfigured = true
        render(<GiteaIntegrationCard />)
        expect(await screen.findByLabelText('Gitea server URL')).toBeTruthy()
        expect(screen.getByText(/is set\. Enter your Gitea server URL below/)).toBeTruthy()
      })

      it('stays quiet when preflight reports no token', async () => {
        render(<GiteaIntegrationCard />)
        expect(await screen.findByLabelText('Gitea server URL')).toBeTruthy()
        expect(screen.queryByText(/is set\. Enter your Gitea server URL below/)).toBeNull()
      })

      it('stays quiet when the token already has a base URL', async () => {
        preflight.giteaTokenConfigured = true
        preflight.giteaBaseUrl = 'https://git.example.test/api/v1'
        render(<GiteaIntegrationCard />)
        expect(await screen.findByLabelText('Gitea server URL')).toBeTruthy()
        expect(screen.queryByText(/is set\. Enter your Gitea server URL below/)).toBeNull()
      })
    })

    it('hides when the env base URL already names the server', async () => {
      status.mockResolvedValue({ ...ENV_TOKEN_ONLY, baseUrl: 'https://git.example.test/api/v1' })
      render(<GiteaIntegrationCard />)
      expect(await screen.findByText(/Configured via environment variables/)).toBeTruthy()
      expect(screen.queryByLabelText('Gitea server URL')).toBeNull()
    })

    it('hides when a saved credential names the server', async () => {
      status.mockResolvedValue(STORED)
      render(<GiteaIntegrationCard />)
      expect(await screen.findByRole('button', { name: 'Disconnect Gitea / Forgejo' })).toBeTruthy()
      expect(screen.queryByLabelText('Gitea server URL')).toBeNull()
    })
  })
})
