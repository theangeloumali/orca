import { writeFileSync } from 'node:fs'
import { expect, test, type ElectronApplication, type Page } from '@stablyai/playwright-test'
import {
  createWorktree,
  enableResumeWorkOnRestart,
  openTerminalTab,
  paneDiagnostics,
  readPaneKeys,
  readPersistedAgents,
  readSinglePane,
  readWorktreePath,
  reportClaudeTurn,
  showTab,
  type AgentPane
} from '../../agents/session-fixtures/reboot-agent-panes'
import {
  readStubEvents,
  writeLoggingStubClaude,
  type StubEvent
} from '../../agents/session-fixtures/logging-stub-claude'
import { cleanupTestRepository } from '../../global-teardown'
import {
  execInTerminal,
  splitActiveTerminalPane,
  waitForActiveTerminalManager,
  waitForPaneCount
} from '../../terminal/layout/terminal-pane-operations'
import { createSeededTestRepo } from '../../workspaces/repository-fixtures/seeded-test-repo'
import { attachRepoAndOpenTerminal, createRestartSession } from '../electron-fixtures/orca-restart'
import { stopLikeTheMachine } from '../electron-fixtures/simulated-reboot'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady
} from '../renderer-probes/store'

// The boot id each launch reads: a reboot changes it, a crash keeps it.
const FIRST_BOOT = 'boot-1'
const REBOOTED_BOOT = 'boot-2'
const RESUME_WINDOW_MS = 60_000
// A continue prompt is typed once the resumed TUI settles; give it time to land or to wrongly repeat.
const PROMPT_SETTLE_MS = 10_000

type Pane = {
  name: string
  pane: AgentPane
  worktreeId: string
  tabId: string
  state: 'working' | 'done'
  cwd: string
}

/** A and B split the shown tab, C is a hidden tab beside it, D sits in another workspace. */
async function arrangeFourAgents(
  page: Page,
  repoPath: string,
  stubCommand: string,
  stubLog: string
): Promise<{ shown: [string, string]; panes: Pane[] }> {
  const worktreeId = await attachRepoAndOpenTerminal(page, repoPath)
  await waitForSessionReady(page)
  await waitForActiveWorktree(page)
  await ensureTerminalVisible(page)
  await waitForActiveTerminalManager(page, 30_000)
  await waitForPaneCount(page, 1, 30_000)
  await page.evaluate(
    (command) =>
      window.__store!.getState().updateSettings({ agentCmdOverrides: { claude: command } }),
    stubCommand
  )
  await splitActiveTerminalPane(page, 'vertical')
  await waitForPaneCount(page, 2, 30_000)
  const tabId = await page.evaluate(
    (id) => window.__store!.getState().tabsByWorktree[id]![0]!.id,
    worktreeId
  )
  await expect
    .poll(async () => (await readPaneKeys(page, tabId)).every((pane) => pane.ptyId))
    .toBe(true)
  const [splitA, splitB] = await readPaneKeys(page, tabId)
  const tabC = await openTerminalTab(page, worktreeId)
  const splitC = await readSinglePane(page, tabC)
  const stamp = Date.now()
  const worktreeD = await createWorktree(page, `reboot-bg-${stamp}`)
  const tabD = await openTerminalTab(page, worktreeD)
  const splitD = await readSinglePane(page, tabD)
  const worktreeDPath = await readWorktreePath(page, worktreeD)
  const panes: Pane[] = [
    { name: 'A', split: splitA!, worktreeId, tabId, state: 'working' as const, cwd: repoPath },
    { name: 'B', split: splitB!, worktreeId, tabId, state: 'done' as const, cwd: repoPath },
    { name: 'C', split: splitC, worktreeId, tabId: tabC, state: 'working' as const, cwd: repoPath },
    {
      name: 'D',
      split: splitD,
      worktreeId: worktreeD,
      tabId: tabD,
      state: 'done' as const,
      cwd: worktreeDPath
    }
  ].map(({ split, ...rest }) => ({
    ...rest,
    pane: { ...split, sessionId: `reboot-${rest.name.toLowerCase()}-${stamp}` }
  }))

  for (const { pane } of panes) {
    await execInTerminal(page, pane.ptyId, stubCommand)
  }
  await expect
    .poll(() => readStubEvents(stubLog).filter((event) => event.kind === 'start').length, {
      timeout: 30_000
    })
    .toBe(panes.length)
  for (const { worktreeId: wtId, pane, state, cwd } of panes) {
    await reportClaudeTurn(page, wtId, pane, state, cwd)
  }
  await showTab(page, worktreeId, tabId)
  return { shown: [worktreeId, tabId], panes }
}

function startsOf(events: StubEvent[], pane: AgentPane): { argv: string[]; cwd: string }[] {
  // The launcher adds flags such as --plugin-dir ahead of the resume pair.
  return events.flatMap((event) =>
    event.kind === 'start' && event.paneKey === pane.paneKey
      ? [{ argv: event.argv.slice(-2), cwd: event.cwd }]
      : []
  )
}

function promptsOf(events: StubEvent[], pane: AgentPane): string[] {
  return events.flatMap((event) =>
    event.kind === 'prompt' && event.paneKey === pane.paneKey ? [event.text] : []
  )
}

async function viewEachHiddenPane(page: Page, panes: Pane[]): Promise<void> {
  for (const { worktreeId, tabId } of panes) {
    await showTab(page, worktreeId, tabId)
    await page.waitForTimeout(PROMPT_SETTLE_MS)
  }
}

async function attachOutcome(
  page: Page,
  panes: Pane[],
  stubLog: string,
  mainLog: string[]
): Promise<void> {
  await test.info().attach('reboot-outcome', {
    body: JSON.stringify(
      {
        panes: panes.map(({ name, pane }) => ({ name, paneKey: pane.paneKey })),
        events: readStubEvents(stubLog),
        diagnostics: await paneDiagnostics(
          page,
          panes.map(({ pane }) => pane.paneKey)
        ).catch((error: unknown) => String(error)),
        mainLog: mainLog
          .join('')
          .split('\n')
          .filter((line) => /resume|reboot|agent/i.test(line))
      },
      null,
      2
    ),
    contentType: 'application/json'
  })
}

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
      await page.waitForTimeout(PROMPT_SETTLE_MS)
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

      await viewEachHiddenPane(page, [paneC!, paneD!])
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
