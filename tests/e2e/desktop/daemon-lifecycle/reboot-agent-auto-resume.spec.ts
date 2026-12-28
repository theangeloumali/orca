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
import { stopLikeTheMachine } from '../electron-fixtures/simulated-reboot'
import { waitForSessionReady } from '../renderer-probes/store'
import {
  PROMPT_SETTLE_MS,
  arrangeFourAgents,
  attachOutcome,
  promptsOf,
  startsOf,
  viewEachHiddenPane
} from './four-agent-panes'

// The boot id each launch reads: a reboot changes it, a crash keeps it.
const FIRST_BOOT = 'boot-1'
const REBOOTED_BOOT = 'boot-2'
const RESUME_WINDOW_MS = 60_000

for (const mode of ['reboot', 'crash'] as const) {
  test(`after a ${mode}, agent panes come back as the machine's stop implies`, async (// oxlint-disable-next-line no-empty-pattern -- Owns its app launches through a restart session.
  {}, testInfo) => {
    test.skip(process.platform === 'win32', 'POSIX signals and a node shebang agent')
    test.setTimeout(360_000)
    const repoPath = createSeededTestRepo({ publishPath: false })
    const stub = writeLoggingStubClaude(testInfo.outputPath())
    const mainLog: string[] = []
    const session = createRestartSession(testInfo)
    enableResumeWorkOnRestart(session.userDataDir)
    let app: ElectronApplication | undefined
    try {
      const first = await session.launch({
        onStderr: (text) => mainLog.push(text),
        extraEnv: { ORCA_E2E_BOOT_IDENTITY: FIRST_BOOT }
      })
      app = first.app
      const { shown, panes } = await arrangeFourAgents(first.page, repoPath, stub.command, stub.log)
      const paneKeys = panes.map(({ pane }) => pane.paneKey)
      // Only what reached disk survives the stop, including which tab was shown.
      await expect
        .poll(() => readPersistedAgents(session.userDataDir, paneKeys), {
          timeout: 30_000,
          message: 'the agents and the shown tab never reached disk'
        })
        .toEqual({ shown, states: panes.map(({ state }) => state), laidOut: panes.map(() => true) })

      await stopLikeTheMachine(first.app, session.userDataDir, mode)
      app = undefined
      writeFileSync(stub.log, '')
      const second = await session.launch({
        onStderr: (text) => mainLog.push(text),
        extraEnv: { ORCA_E2E_BOOT_IDENTITY: mode === 'reboot' ? REBOOTED_BOOT : FIRST_BOOT }
      })
      app = second.app
      const page = second.page
      await waitForSessionReady(page)
      const [paneA, , paneC, paneD] = panes
      const expectedStarts = mode === 'reboot' ? panes : [paneA!]
      await expect
        .poll(
          () => expectedStarts.every(({ pane }) => startsOf(readStubEvents(stub.log), pane).length),
          { timeout: RESUME_WINDOW_MS }
        )
        .toBe(true)
        .catch(() => {})
      await waitUntilStubLogStaysQuiet(stub.log, PROMPT_SETTLE_MS)
      const beforeViewing = readStubEvents(stub.log)
      const shownAfterRelaunch = await page.evaluate(() => {
        const state = window.__store!.getState()
        return [state.activeWorktreeId, state.activeTabId]
      })
      expect.soft(shownAfterRelaunch, 'nothing was clicked or viewed').toEqual(shown)

      for (const { name, pane, state, cwd } of panes) {
        const resumed = [{ argv: ['--resume', pane.sessionId], cwd }]
        if (mode === 'reboot') {
          expect.soft(startsOf(beforeViewing, pane), `${name} resumed unviewed`).toEqual(resumed)
          expect
            .soft(promptsOf(beforeViewing, pane), `${name} continue prompts`)
            .toHaveLength(state === 'working' ? 1 : 0)
        } else if (name === 'A') {
          expect.soft(startsOf(beforeViewing, pane), 'A resumed after a crash').toEqual(resumed)
        } else if (name !== 'B') {
          expect.soft(startsOf(beforeViewing, pane), `${name} waits to be viewed`).toEqual([])
        }
        if (mode === 'crash') {
          expect
            .soft(promptsOf(beforeViewing, pane), `${name} gets no continue prompt after a crash`)
            .toEqual([])
        }
      }

      await viewEachHiddenPane(page, [paneC!, paneD!], stub.log)
      const afterViewing = readStubEvents(stub.log)
      for (const { name, pane, cwd } of [paneC!, paneD!]) {
        expect
          .soft(startsOf(afterViewing, pane), `${name} starts exactly once after being viewed`)
          .toEqual([{ argv: ['--resume', pane.sessionId], cwd }])
        if (mode === 'crash') {
          expect
            .soft(promptsOf(afterViewing, pane), `${name} gets no continue prompt when viewed`)
            .toEqual([])
        }
      }
      await attachOutcome(page, panes, stub.log, mainLog)
    } finally {
      await session.dispose(app)
      cleanupTestRepository(repoPath)
    }
  })
}
