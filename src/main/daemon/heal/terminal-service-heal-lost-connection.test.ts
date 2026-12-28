import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const DAEMON_PID = 4242

const { relayClient, listRelays, restartDaemon } = vi.hoisted(() => {
  Object.defineProperty(process, 'platform', { value: 'darwin' })
  const relayClient: { current: unknown } = { current: null }
  return { relayClient, listRelays: vi.fn(), restartDaemon: vi.fn() }
})

vi.mock('../providers/lifecycle/daemon-provider-restart', () => ({ restartDaemon }))
vi.mock('../providers/lifecycle/daemon-provider-state', () => ({
  getDaemonProvider: () => ({}),
  getDaemonEndpointFacts: () => ({ pidPath: '/tmp/orca-heal.pid', runtimeDir: null }),
  getProviderRelayHostClient: () => relayClient.current
}))
vi.mock('../endpoint/identity/daemon-endpoint-incarnation', () => ({
  readDaemonPidRecordAsync: async () => ({ pid: DAEMON_PID, startedAtMs: 1_000 })
}))
vi.mock('../resume-window/agent-resume-window', () => ({ openAgentResumeWindow: vi.fn() }))
vi.mock('../../provider-relay/provider-relay-instance-listing', () => ({
  listProviderRelayInstance: listRelays
}))
vi.mock('./bundle-install-staleness', () => ({ isDaemonOlderThanBundleInstall: async () => false }))
vi.mock('./terminal-host-start', () => ({
  oldestServiceStart: (startedAtMs: number) => startedAtMs,
  readTerminalHostStartedAtMs: async () => null
}))

import { createTerminalServiceHealer } from './terminal-service-heal'

function disconnectedClient(connect: () => Promise<void>) {
  let connected = false
  return {
    ensureConnected: async () => {
      await connect()
      connected = true
    },
    getDaemonIdentity: () => (connected ? { pid: DAEMON_PID, launchNonce: 'start-1' } : null)
  }
}

async function healAfterDenial() {
  const healer = createTerminalServiceHealer()
  await healer.healStaleTerminalServiceAfterStartup()
  return healer.healTerminalService('folder_access_denied', { expectedDaemonPid: DAEMON_PID })
}

describe('a folder heal while the connection to the service is down', () => {
  beforeEach(() => {
    listRelays.mockResolvedValue(new Map([['chat-1', { exit: null }]]))
    restartDaemon.mockResolvedValue({ killedCount: 1 })
  })
  afterEach(() => {
    vi.clearAllMocks()
    relayClient.current = null
  })

  it('connects again to ask whether a chat is mid-reply', async () => {
    relayClient.current = disconnectedClient(async () => {})
    await expect(healAfterDenial()).resolves.toEqual({ status: 'skipped', reason: 'chats_working' })
    expect(restartDaemon).not.toHaveBeenCalled()
  })

  it('waits when it cannot connect to ask', async () => {
    relayClient.current = disconnectedClient(async () => {
      throw new Error('connect ECONNREFUSED')
    })
    await expect(healAfterDenial()).resolves.toEqual({ status: 'skipped', reason: 'chats_working' })
    expect(restartDaemon).not.toHaveBeenCalled()
  })

  it('heals once it knows that no chat runs under the service', async () => {
    listRelays.mockResolvedValue(new Map())
    relayClient.current = disconnectedClient(async () => {})
    await expect(healAfterDenial()).resolves.toMatchObject({ status: 'healed' })
  })

  it('heals a service too old to run chats', async () => {
    await expect(healAfterDenial()).resolves.toMatchObject({ status: 'healed' })
  })
})
