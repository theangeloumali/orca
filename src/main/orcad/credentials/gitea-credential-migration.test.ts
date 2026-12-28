import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type * as os from 'node:os'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { _resetSecretStoreForTests, setSecretStore } from '#shared/secure-storage/secret-store'
import { readStoredCredentialToken } from '../../credentials/integration-credential-file'
import { migratePlaintextCredentials } from './orcad-plaintext-credential-migration'
import { createOrcadSecretStore } from './orcad-secret-store'

const home = vi.hoisted(() => ({ dir: '' }))
vi.mock('node:os', async (actual) => ({
  ...(await actual<typeof os>()),
  homedir: () => home.dir
}))

afterEach(() => {
  _resetSecretStoreForTests()
  rmSync(home.dir, { recursive: true, force: true })
})

it('seals a plaintext Gitea credential along with the others', async () => {
  home.dir = mkdtempSync(join(tmpdir(), 'orcad-gitea-migration-'))
  const store = createOrcadSecretStore()
  await store.prepare({
    keyDir: home.dir,
    platform: 'linux',
    env: {},
    legacyKeyring: null,
    machineIdentity: () => '0123456789abcdef0123456789abcdef'
  })
  setSecretStore(store)
  const path = join(home.dir, '.orca', 'gitea-credential.enc')
  mkdirSync(join(home.dir, '.orca'))
  const saved = JSON.stringify({ token: 'fake-gitea-secret', baseUrl: 'https://git.example.test' })
  writeFileSync(path, saved, 'utf8')

  expect(await migratePlaintextCredentials(store)).toEqual({ sealed: 1, failed: 0 })

  const raw = readFileSync(path)
  expect(raw.includes(Buffer.from('fake-gitea-secret'))).toBe(false)
  expect(await readStoredCredentialToken('Gitea', raw)).toBe(saved)
})
