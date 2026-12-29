import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const DAEMON_PID = 4242

const { daemon, listRelays, restartDaemon } = vi.hoisted(() => {
  Object.defineProperty(process, 'platform', { value: 'darwin' })
  const daemon: { provider: unknown } = { provider: null }
  return { daemon, listRelays: vi.fn(), restartDaemon: vi.fn() }
})

vi.mock('../providers/lifecycle/daemon-provider-restart', () => ({ restartDaemon }))
vi.mock('../providers/lifecycle/daemon-provider-state', () => ({
  getDaemonProvider: () => daemon.provider,
  getDaemonEndpointFacts: () => ({ pidPath: '/tmp/orca-heal.pid', runtimeDir: null })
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

import { DegradedDaemonPtyProvider } from '../providers/routing/degraded-daemon-pty-provider'
import { createTerminalServiceHealer } from './terminal-service-heal'

function disconnectedService(connect: () => Promise<void>) {
  let connected = false
  const client = {
    ensureConnected: async () => {
      await connect()
      connected = true
    },
    getDaemonIdentity: () => (connected ? { pid: DAEMON_PID, launchNonce: 'start-1' } : null)
  }
  return { getProviderRelayClient: () => client }
}

function degraded(service: ReturnType<typeof disconnectedService>) {
  return Object.create(DegradedDaemonPtyProvider.prototype, {
    getCurrentAdapter: { value: () => service }
  })
}

async function healAfterDenial() {
  const healer = createTerminalServiceHealer()
  await healer.healStaleTerminalServiceAfterStartup()
  return healer.healTerminalService('folder_access_denied', { expectedDaemonPid: DAEMON_PID })
}

describe('a folder heal while the connection to the service is down', () => {
  beforeEach(() => {
    listRelays.mockResolvedValue(new Map([['chat-1', { exit: null }]]))
    restartDaemon.mockResolvedValue({ status: 'restarted', killedCount: 1 })
  })
  afterEach(() => {
    vi.clearAllMocks()
    daemon.provider = null
  })

  it('connects again to ask whether a chat is mid-reply', async () => {
    daemon.provider = disconnectedService(async () => {})
    await expect(healAfterDenial()).resolves.toEqual({ status: 'skipped', reason: 'chats_working' })
    expect(restartDaemon).not.toHaveBeenCalled()
  })

  it('waits when it cannot connect to ask', async () => {
    daemon.provider = disconnectedService(async () => {
      throw new Error('connect ECONNREFUSED')
    })
    await expect(healAfterDenial()).resolves.toEqual({ status: 'skipped', reason: 'chats_working' })
    expect(restartDaemon).not.toHaveBeenCalled()
  })

  it('heals once it knows that no chat runs under the service', async () => {
    listRelays.mockResolvedValue(new Map())
    daemon.provider = disconnectedService(async () => {})
    await expect(healAfterDenial()).resolves.toMatchObject({ status: 'healed' })
  })

  it('waits for a chat on a service that can no longer start terminals', async () => {
    daemon.provider = degraded(disconnectedService(async () => {}))
    await expect(healAfterDenial()).resolves.toEqual({ status: 'skipped', reason: 'chats_working' })
    expect(restartDaemon).not.toHaveBeenCalled()
  })
})
