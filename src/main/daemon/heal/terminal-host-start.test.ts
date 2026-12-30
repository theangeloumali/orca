import { mkdtemp, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { resolveDetachedRustPtyHostEndpoint } from '../../pty/rust-pty-host/rust-pty-host-endpoint'
import { terminalHostOwnerFilePath } from '../process-scopes/terminal-host-scope'
import { readTerminalHostStartedAtMs } from './terminal-host-start'

const NONCE = 'nonce-1'
const HOST = { pid: 73057, startedAtMs: 1_400 }

async function runtimeDirWith(record: string | null, owner: string | null): Promise<string> {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'heal-host-')))
  if (record !== null) {
    await writeFile(resolveDetachedRustPtyHostEndpoint(dir).pidPath, record)
  }
  if (owner !== null) {
    await writeFile(terminalHostOwnerFilePath(dir), owner)
  }
  return dir
}

const ownedHostDir = () => runtimeDirWith(JSON.stringify(HOST), `daemon-${NONCE} pid:${HOST.pid}\n`)

describe('readTerminalHostStartedAtMs', () => {
  it('reads the live start of the host this service owns', async () => {
    const processStartedAtMs = vi.fn(async () => 1_000)
    await expect(
      readTerminalHostStartedAtMs(await ownedHostDir(), NONCE, { processStartedAtMs })
    ).resolves.toBe(1_000)
    expect(processStartedAtMs).toHaveBeenCalledWith(HOST.pid)
  })

  it('ignores a recorded pid that now names another process', async () => {
    const processStartedAtMs = vi.fn(async () => 500_000)
    await expect(
      readTerminalHostStartedAtMs(await ownedHostDir(), NONCE, { processStartedAtMs })
    ).resolves.toBeNull()
  })

  it('ignores a host another service owns, or one with no owner record', async () => {
    const processStartedAtMs = vi.fn(async () => 1_000)
    const record = JSON.stringify(HOST)
    for (const owner of [`daemon-other pid:${HOST.pid}`, `daemon-${NONCE} pid:1234`, null]) {
      await expect(
        readTerminalHostStartedAtMs(await runtimeDirWith(record, owner), NONCE, {
          processStartedAtMs
        })
      ).resolves.toBeNull()
    }
    await expect(
      readTerminalHostStartedAtMs(await ownedHostDir(), null, { processStartedAtMs })
    ).resolves.toBeNull()
    expect(processStartedAtMs).not.toHaveBeenCalled()
  })

  it('is null without a runtime dir or a readable host record', async () => {
    const processStartedAtMs = vi.fn(async () => 1_000)
    await expect(
      readTerminalHostStartedAtMs(null, NONCE, { processStartedAtMs })
    ).resolves.toBeNull()
    const owner = `daemon-${NONCE} pid:${HOST.pid}`
    for (const record of [null, 'not json', JSON.stringify({ pid: HOST.pid })]) {
      await expect(
        readTerminalHostStartedAtMs(await runtimeDirWith(record, owner), NONCE, {
          processStartedAtMs
        })
      ).resolves.toBeNull()
    }
    expect(processStartedAtMs).not.toHaveBeenCalled()
  })
})
