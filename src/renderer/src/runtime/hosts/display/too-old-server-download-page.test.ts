import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { describeRuntimeCompatBlock } from '#shared/remote-runtime/protocol/protocol-compat'
import { describeServerTooOld } from './runtime-host-copy'

const FORK_RELEASES = 'github.com/theangeloumali/orca/releases'
const LOCALES = join(import.meta.dirname, '../../../i18n/locales')

describe('the download page a too old server is sent to', () => {
  it("names the fork's releases in the app and on the command line", () => {
    const onCommandLine = describeRuntimeCompatBlock(
      {
        kind: 'blocked',
        reason: 'server-too-old',
        clientProtocolVersion: 3,
        serverProtocolVersion: 1,
        requiredServerProtocolVersion: 2
      },
      'M1 Pro'
    )
    for (const message of [describeServerTooOld('M1 Pro'), onCommandLine]) {
      expect(message).toContain(`open ${FORK_RELEASES}, install Orca`)
    }
  })

  it.each(readdirSync(LOCALES).filter((file) => file.endsWith('.json')))(
    'never sends anyone to the official download page: %s',
    (file) => {
      const text = readFileSync(join(LOCALES, file), 'utf8')
      expect(text.includes('orca.dev/download')).toBe(false)
      expect(text.includes('{{downloadPage}}')).toBe(true)
    }
  )
})
