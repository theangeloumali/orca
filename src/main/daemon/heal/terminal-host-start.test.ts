import { mkdtemp, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { readTerminalHostStartedAtMs } from './terminal-host-start'

async function runtimeDirWith(record: string | null): Promise<string> {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'heal-host-')))
  if (record !== null) {
    await writeFile(join(dir, 'pty-host-v1.pid'), record)
  }
  return dir
}

describe('readTerminalHostStartedAtMs', () => {
  it('reads the live start time of the pid orca-terminal-host recorded', async () => {
    const processStartedAtMs = vi.fn(async () => 1_000)
    const dir = await runtimeDirWith(JSON.stringify({ pid: 73057, startedAtMs: 1_400 }))
    await expect(readTerminalHostStartedAtMs(dir, { processStartedAtMs })).resolves.toBe(1_000)
    expect(processStartedAtMs).toHaveBeenCalledWith(73057)
  })

  it('ignores a recorded pid that now names another process', async () => {
    const processStartedAtMs = vi.fn(async () => 500_000)
    const dir = await runtimeDirWith(JSON.stringify({ pid: 73057, startedAtMs: 1_000 }))
    await expect(readTerminalHostStartedAtMs(dir, { processStartedAtMs })).resolves.toBeNull()
  })

  it('is null without a runtime dir or a readable host record', async () => {
    const processStartedAtMs = vi.fn(async () => 1_000)
    await expect(readTerminalHostStartedAtMs(null, { processStartedAtMs })).resolves.toBeNull()
    for (const record of [
      null,
      'not json',
      JSON.stringify({ pid: 'x' }),
      JSON.stringify({ pid: 7 })
    ]) {
      await expect(
        readTerminalHostStartedAtMs(await runtimeDirWith(record), { processStartedAtMs })
      ).resolves.toBeNull()
    }
    expect(processStartedAtMs).not.toHaveBeenCalled()
  })
})
