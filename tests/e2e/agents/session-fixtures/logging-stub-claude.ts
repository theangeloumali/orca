// A stub claude for reboot specs: it looks like Claude to resume readiness and logs every start and prompt.
import { chmodSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect } from '@stablyai/playwright-test'
import { isPlainRecord } from '../../../../src/shared/validation/plain-record'

const STUB_AGENT = path.resolve('tests/e2e/fixtures/golden-stub-agent/golden-stub-agent.js')

export type StubEvent =
  | { kind: 'start'; paneKey: string | null; argv: string[]; cwd: string }
  | { kind: 'prompt'; paneKey: string | null; text: string }

/** The stub claude, plus a log of every start (argv, cwd) and every submitted prompt line. */
export function writeLoggingStubClaude(dir: string): { command: string; log: string } {
  const command = path.join(dir, 'claude')
  const log = path.join(dir, 'stub-claude-events.jsonl')
  writeFileSync(log, '')
  writeFileSync(
    command,
    [
      '#!/usr/bin/env node',
      "const { appendFileSync, realpathSync } = require('node:fs')",
      'const paneKey = process.env.ORCA_PANE_KEY ?? null',
      `const record = (event) => appendFileSync(${JSON.stringify(log)}, JSON.stringify({ paneKey, ...event }) + '\\n')`,
      "record({ kind: 'start', argv: process.argv.slice(2), cwd: realpathSync(process.cwd()) })",
      "// Draw Claude's composer (palette-updates anchor, then the ❯ glyph) so resume readiness sees Claude.",
      'const write = process.stdout.write.bind(process.stdout)',
      "process.stdout.write = (data, ...rest) => write(typeof data === 'string' ? data.replace(/\\r\\n> /g, '\\r\\n\\u276f\\u00a0') : data, ...rest)",
      "write('\\x1b[?2031h')",
      `require(${JSON.stringify(STUB_AGENT)})`,
      "let line = ''",
      "process.stdin.on('data', (chunk) => {",
      '  // Bracketed paste and kitty Enter arrive as escapes; keep only the typed text.',
      '  const text = String(chunk)',
      "    .replace(/\\x1b\\[20[01]~/g, '')",
      "    .replace(/\\x1b\\[13(;1)?u/g, '\\r')",
      "    .replace(/\\x1b(\\[[0-9;?]*[ -\\/]*[@-~]|O[@-~])/g, '')",
      '  for (const char of text) {',
      "    if (char === '\\r' || char === '\\n') {",
      "      if (line.trim()) record({ kind: 'prompt', text: line })",
      "      line = ''",
      "    } else if (char >= ' ') {",
      '      line += char',
      '    }',
      '  }',
      '})',
      ''
    ].join('\n')
  )
  chmodSync(command, 0o755)
  return { command, log }
}

function isStubEvent(value: unknown): value is StubEvent {
  return isPlainRecord(value) && (value.kind === 'start' || value.kind === 'prompt')
}

export function withoutLauncherFlags(argv: string[]): string[] {
  const resumeAt = argv.indexOf('--resume')
  return resumeAt === -1 ? argv : argv.slice(resumeAt, resumeAt + 2)
}

export async function waitUntilStubLogStaysQuiet(log: string, quietMs: number): Promise<void> {
  const askedAt = Date.now()
  await expect
    .poll(() => Date.now() - Math.max(askedAt, statSync(log).mtimeMs), {
      timeout: quietMs * 4,
      message: `the stub agents never went quiet for ${quietMs} ms`
    })
    .toBeGreaterThanOrEqual(quietMs)
}

export function readStubEvents(log: string): StubEvent[] {
  return readFileSync(log, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const event: unknown = JSON.parse(line)
      if (!isStubEvent(event)) {
        throw new Error(`Unexpected stub claude log line: ${line}`)
      }
      return event
    })
}
