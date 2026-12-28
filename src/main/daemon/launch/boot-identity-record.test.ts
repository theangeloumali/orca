import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recordBootIdentity, type BootIdentityDeps } from './boot-identity-record'

const NOW = 1_000_000_000
const FIRST_BOOT_START = NOW - 500_000

let runtimeDir = ''
const storedPath = () => join(runtimeDir, 'boot-identity.json')
const stored = (): unknown => JSON.parse(readFileSync(storedPath(), 'utf8'))

function depsOf(overrides: Partial<BootIdentityDeps> = {}): BootIdentityDeps {
  return {
    readBootId: async () => 'boot-1',
    now: () => NOW,
    readBootTimeMs: (now) => now - 500_000,
    ...overrides
  }
}

beforeEach(() => {
  runtimeDir = mkdtempSync(join(tmpdir(), 'boot-identity-'))
})
afterEach(() => {
  rmSync(runtimeDir, { recursive: true, force: true })
})

describe('recordBootIdentity', () => {
  it('stores the boot id with its start and is no reboot on the first launch', async () => {
    await expect(recordBootIdentity(runtimeDir, depsOf())).resolves.toBeNull()
    expect(stored()).toEqual({ bootId: 'boot-1', bootTimeMs: FIRST_BOOT_START })
  })

  it('is no reboot on a later launch of the same boot, and keeps the stored record', async () => {
    await recordBootIdentity(runtimeDir, depsOf())
    const later = depsOf({ now: () => NOW + 3_600_000 })
    await expect(recordBootIdentity(runtimeDir, later)).resolves.toBeNull()
    expect(stored()).toEqual({ bootId: 'boot-1', bootTimeMs: FIRST_BOOT_START })
  })

  it('is a reboot when the boot id changed: names when the previous boot began and stores the new one', async () => {
    await recordBootIdentity(runtimeDir, depsOf())
    const afterReboot = depsOf({
      readBootId: async () => 'boot-2',
      now: () => NOW + 7_200_000,
      readBootTimeMs: (now) => now - 60_000
    })
    await expect(recordBootIdentity(runtimeDir, afterReboot)).resolves.toBe(FIRST_BOOT_START)
    expect(stored()).toEqual({ bootId: 'boot-2', bootTimeMs: NOW + 7_200_000 - 60_000 })
  })

  it('is not fooled by a clock change: only the id decides', async () => {
    await recordBootIdentity(runtimeDir, depsOf())
    const clockJumped = depsOf({
      now: () => NOW + 86_400_000 * 30,
      readBootTimeMs: () => NOW + 86_400_000 * 30
    })
    await expect(recordBootIdentity(runtimeDir, clockJumped)).resolves.toBeNull()
  })

  it('is no reboot and writes nothing when the id cannot be read', async () => {
    await expect(
      recordBootIdentity(runtimeDir, depsOf({ readBootId: async () => undefined }))
    ).resolves.toBeNull()
    expect(() => readFileSync(storedPath())).toThrow()
  })

  it('keeps the stored boot when a later id cannot be read', async () => {
    await recordBootIdentity(runtimeDir, depsOf())
    await recordBootIdentity(runtimeDir, depsOf({ readBootId: async () => undefined }))
    expect(stored()).toEqual({ bootId: 'boot-1', bootTimeMs: FIRST_BOOT_START })
  })

  it('is no reboot and writes nothing where the boot time is unknown (Windows Fast Startup)', async () => {
    const windows = depsOf({ readBootTimeMs: () => null })
    await recordBootIdentity(runtimeDir, windows)
    await expect(
      recordBootIdentity(runtimeDir, { ...windows, readBootId: async () => 'boot-2' })
    ).resolves.toBeNull()
    expect(() => readFileSync(storedPath())).toThrow()
  })

  it.each([
    ['not json', 'garbage'],
    ['a record without an id', JSON.stringify({ bootTimeMs: 5 })],
    ['a record with a non-numeric start', JSON.stringify({ bootId: 'boot-0', bootTimeMs: 'x' })]
  ])('treats %s as a first launch', async (_name, text) => {
    writeFileSync(storedPath(), text)
    await expect(recordBootIdentity(runtimeDir, depsOf())).resolves.toBeNull()
    expect(stored()).toEqual({ bootId: 'boot-1', bootTimeMs: FIRST_BOOT_START })
  })

  it('survives a failed write: the launch is no reboot and says so', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const missingDir = join(runtimeDir, 'missing')
    await expect(recordBootIdentity(missingDir, depsOf())).resolves.toBeNull()
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })
})
