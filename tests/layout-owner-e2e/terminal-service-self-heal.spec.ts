// An in-place update leaves the old terminal service running; macOS then denies it the user's folders.
// The relaunch must replace that service by itself and bring every agent back, with no click.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import type { ElectronApplication } from '@stablyai/playwright-test'
import { test, expect } from './helpers/orca-app'
import { TEST_REPO_PATH_FILE } from './global-setup'
import { waitForSessionReady } from './helpers/store'
import { enableResumeWorkOnRestart } from '../e2e/agents/session-fixtures/reboot-agent-panes'
import { createRestartSession } from './helpers/orca-restart'
import {
  readStubEvents,
  writeLoggingStubClaude
} from '../e2e/agents/session-fixtures/logging-stub-claude'
import {
  arrangeFourAgents,
  isAlive,
  paneDiagnostics,
  promptsOf,
  readDaemonPid,
  startsOf
} from './helpers/four-agent-panes'

const BOOT = 'boot-1'

/** The service's pid, or null while a replacement has not written its record yet. */
function currentDaemon(userDataDir: string): number | null {
  try {
    return readDaemonPid(userDataDir)
  } catch {
    return null
  }
}
const HEAL_WINDOW_MS = 90_000
// Past the healer's 5 s install margin, so a service started seconds ago still reads as older.
const INSTALL_AFTER_START_MS = 6_000
const PROMPT_SETTLE_MS = 10_000

for (const update of ['installed after the service started', 'no update'] as const) {
  const stale = update !== 'no update'
  test(`terminal service self-heal: ${update}`, async (// oxlint-disable-next-line no-empty-pattern -- Playwright's second fixture arg is testInfo; the first must be an object destructure to opt out of the default fixture set.
  {}, testInfo) => {
    test.skip(process.platform !== 'darwin', 'macOS folder permissions are what go stale')
    test.setTimeout(420_000)
    const repoPath = readFileSync(TEST_REPO_PATH_FILE, 'utf-8').trim()
    if (!repoPath || !existsSync(repoPath)) {
      test.skip(true, 'Global setup did not produce a seeded test repo')
      return
    }
    const stub = writeLoggingStubClaude(testInfo.outputPath())
    const mainLog: string[] = []
    const session = createRestartSession(testInfo)
    enableResumeWorkOnRestart(session.userDataDir)
    let app: ElectronApplication | null = null
    try {
      const first = await session.launch({
        onStderr: (text) => mainLog.push(text),
        extraEnv: { ORCA_E2E_BOOT_IDENTITY: BOOT }
      })
      app = first.app
      const { worktreeId, tabId, scenarios } = await arrangeFourAgents(
        first.page,
        repoPath,
        stub,
        session.userDataDir
      )
      const oldDaemon = readDaemonPid(session.userDataDir)
      // Quitting keeps the service and its agents alive, as an in-place update does.
      await session.close(first.app)
      app = null
      expect(isAlive(oldDaemon), 'the service outlived the app').toBe(true)
      writeFileSync(stub.log, '')

      const second = await session.launch({
        onStderr: (text) => mainLog.push(text),
        extraEnv: {
          ORCA_E2E_BOOT_IDENTITY: BOOT,
          ...(stale
            ? { ORCA_E2E_BUNDLE_INSTALLED_AT_MS: String(Date.now() + INSTALL_AFTER_START_MS) }
            : {})
        }
      })
      app = second.app
      second.app.process().stdout?.on('data', (chunk: Buffer) => mainLog.push(chunk.toString()))
      await waitForSessionReady(second.page)
      if (stale) {
        await expect
          .poll(
            () =>
              !isAlive(oldDaemon) &&
              [null, oldDaemon].every((pid) => currentDaemon(session.userDataDir) !== pid),
            {
              timeout: HEAL_WINDOW_MS,
              message: 'the stale service was never replaced'
            }
          )
          .toBe(true)
        await expect
          .poll(
            () => scenarios.every(({ pane }) => startsOf(readStubEvents(stub.log), pane).length),
            {
              timeout: HEAL_WINDOW_MS
            }
          )
          .toBe(true)
          .catch(() => {})
      }
      await second.page.waitForTimeout(PROMPT_SETTLE_MS)

      const events = readStubEvents(stub.log)
      const shownAfterRelaunch = await second.page.evaluate(() => {
        const state = window.__store!.getState()
        return [state.activeWorktreeId, state.activeTabId]
      })
      await testInfo.attach('heal-diagnostics', {
        body: JSON.stringify(
          {
            panes: Object.fromEntries(scenarios.map(({ name, pane }) => [name, pane.paneKey])),
            events,
            diagnostics: await paneDiagnostics(
              second.page,
              scenarios.map(({ pane }) => pane.paneKey)
            ),
            mainLog: mainLog
              .join('')
              .split('\n')
              .filter((line) => /heal|resume|agent/i.test(line))
          },
          null,
          2
        ),
        contentType: 'application/json'
      })
      expect.soft(shownAfterRelaunch, 'nothing was clicked or viewed').toEqual([worktreeId, tabId])
      if (!stale) {
        expect.soft(isAlive(oldDaemon), 'a current service is kept').toBe(true)
        for (const { name, pane } of scenarios) {
          expect.soft(startsOf(events, pane), `pane ${name} kept running`).toEqual([])
        }
        return
      }
      for (const { name, pane, state, cwd } of scenarios) {
        expect
          .soft(startsOf(events, pane), `pane ${name} resumed in place with --resume`)
          .toEqual([{ argv: ['--resume', pane.sessionId], cwd }])
        expect
          .soft(promptsOf(events, pane), `pane ${name} continue prompts`)
          .toHaveLength(state === 'working' ? 1 : 0)
      }
    } finally {
      await testInfo.attach('heal-main-log', {
        body: mainLog
          .join('')
          .split('\n')
          .filter((line) => /heal|resume|daemon/i.test(line))
          .join('\n'),
        contentType: 'text/plain'
      })
      await session.dispose(app ?? undefined)
    }
  })
}
