// An in-place update leaves the old terminal service running; macOS then denies it the user's folders.
// The relaunch must replace that service by itself and bring every agent back, with no click.
import { writeFileSync } from 'node:fs'
import { expect, test, type ElectronApplication } from '@stablyai/playwright-test'
import {
  enableResumeWorkOnRestart,
  readPersistedAgents
} from '../../agents/session-fixtures/reboot-agent-panes'
import {
  readStubEvents,
  waitUntilStubLogStaysQuiet,
  writeLoggingStubClaude
} from '../../agents/session-fixtures/logging-stub-claude'
import { cleanupTestRepository } from '../../global-teardown'
import { createSeededTestRepo } from '../../workspaces/repository-fixtures/seeded-test-repo'
import { createRestartSession } from '../electron-fixtures/orca-restart'
import { hasPidExited, readDaemonPidFiles } from '../electron-fixtures/electron-process-shutdown'
import { waitForSessionReady } from '../renderer-probes/store'
import {
  PROMPT_SETTLE_MS,
  arrangeFourAgents,
  attachOutcome,
  promptsOf,
  startsOf,
  viewEachHiddenPane
} from './four-agent-panes'

const BOOT = 'boot-1'
const HEAL_WINDOW_MS = 90_000
// Past the healer's 5 s install margin, so a service started seconds ago still reads as older.
const INSTALL_AFTER_START_MS = 6_000

function liveDaemons(userDataDir: string): number[] {
  return readDaemonPidFiles(userDataDir).filter((pid) => !hasPidExited(pid))
}

for (const update of ['installed after the service started', 'no update'] as const) {
  const stale = update !== 'no update'
  test(`terminal service self-heal: ${update}`, async (// oxlint-disable-next-line no-empty-pattern -- Owns its app launches through a restart session.
  {}, testInfo) => {
    test.skip(process.platform !== 'darwin', 'macOS folder permissions are what go stale')
    test.setTimeout(420_000)
    const repoPath = createSeededTestRepo({ publishPath: false })
    const stub = writeLoggingStubClaude(testInfo.outputPath())
    const mainLog: string[] = []
    const session = createRestartSession(testInfo)
    enableResumeWorkOnRestart(session.userDataDir)
    let app: ElectronApplication | undefined
    try {
      const first = await session.launch({
        onStderr: (text) => mainLog.push(text),
        extraEnv: { ORCA_E2E_BOOT_IDENTITY: BOOT }
      })
      app = first.app
      const { shown, panes } = await arrangeFourAgents(first.page, repoPath, stub.command, stub.log)
      const paneKeys = panes.map(({ pane }) => pane.paneKey)
      await expect
        .poll(() => readPersistedAgents(session.userDataDir, paneKeys), { timeout: 30_000 })
        .toEqual({ shown, states: panes.map(({ state }) => state), laidOut: panes.map(() => true) })

      const oldDaemons = liveDaemons(session.userDataDir)
      expect(oldDaemons, 'the test-owned terminal service is running').not.toEqual([])
      // Quitting keeps the service and its agents alive, as an in-place update does.
      await session.close(first.app)
      app = undefined
      expect(liveDaemons(session.userDataDir), 'the service outlived the app').toEqual(oldDaemons)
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
      const page = second.page
      await waitForSessionReady(page)

      if (!stale) {
        await waitUntilStubLogStaysQuiet(stub.log, PROMPT_SETTLE_MS * 2)
        expect
          .soft(liveDaemons(session.userDataDir), 'a current service is kept')
          .toEqual(oldDaemons)
        for (const { name, pane } of panes) {
          expect.soft(startsOf(readStubEvents(stub.log), pane), `${name} kept running`).toEqual([])
        }
        await attachOutcome(page, panes, stub.log, mainLog, 'heal-outcome')
        return
      }

      await expect
        .poll(() => oldDaemons.every(hasPidExited) && liveDaemons(session.userDataDir).length > 0, {
          timeout: HEAL_WINDOW_MS,
          message: 'the stale service was never replaced'
        })
        .toBe(true)
      await expect
        .poll(() => panes.every(({ pane }) => startsOf(readStubEvents(stub.log), pane).length), {
          timeout: HEAL_WINDOW_MS
        })
        .toBe(true)
        .catch(() => {})
      await waitUntilStubLogStaysQuiet(stub.log, PROMPT_SETTLE_MS)
      const beforeViewing = readStubEvents(stub.log)
      const shownAfterHeal = await page.evaluate(() => {
        const state = window.__store!.getState()
        return [state.activeWorktreeId, state.activeTabId]
      })
      expect.soft(shownAfterHeal, 'nothing was clicked or viewed').toEqual(shown)
      for (const { name, pane, state, cwd } of panes) {
        expect
          .soft(startsOf(beforeViewing, pane), `${name} resumed in place, unviewed`)
          .toEqual([{ argv: ['--resume', pane.sessionId], cwd }])
        expect
          .soft(promptsOf(beforeViewing, pane), `${name} continue prompts`)
          .toHaveLength(state === 'working' ? 1 : 0)
      }

      const hidden = panes.filter(({ tabId }) => tabId !== shown[1])
      await viewEachHiddenPane(page, hidden, stub.log)
      const afterViewing = readStubEvents(stub.log)
      for (const { name, pane, state, cwd } of hidden) {
        expect
          .soft(startsOf(afterViewing, pane), `${name} is not started again when viewed`)
          .toEqual([{ argv: ['--resume', pane.sessionId], cwd }])
        expect
          .soft(promptsOf(afterViewing, pane), `${name} gets no second continue`)
          .toHaveLength(state === 'working' ? 1 : 0)
      }
      await attachOutcome(page, panes, stub.log, mainLog, 'heal-outcome')
    } finally {
      await session.dispose(app)
      cleanupTestRepository(repoPath)
    }
  })
}
