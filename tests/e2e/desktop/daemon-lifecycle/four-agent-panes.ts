// Four agents spread over a shown split, a hidden tab and another workspace, shared by the restart specs.
import { expect, test, type Page } from '@stablyai/playwright-test'
import {
  createWorktree,
  openTerminalTab,
  paneDiagnostics,
  readPaneKeys,
  readSinglePane,
  readWorktreePath,
  reportClaudeTurn,
  showTab,
  type AgentPane
} from '../../agents/session-fixtures/reboot-agent-panes'
import {
  readStubEvents,
  waitUntilStubLogStaysQuiet,
  withoutLauncherFlags,
  type StubEvent
} from '../../agents/session-fixtures/logging-stub-claude'
import {
  execInTerminal,
  splitActiveTerminalPane,
  waitForActiveTerminalManager,
  waitForPaneCount
} from '../../terminal/layout/terminal-pane-operations'
import { attachRepoAndOpenTerminal } from '../electron-fixtures/orca-restart'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady
} from '../renderer-probes/store'

// A continue prompt is typed once the resumed TUI settles; give it time to land or to wrongly repeat.
export const PROMPT_SETTLE_MS = 10_000

export type Pane = {
  name: string
  pane: AgentPane
  worktreeId: string
  tabId: string
  state: 'working' | 'done'
  cwd: string
}

/** A and B split the shown tab, C is a hidden tab beside it, D sits in another workspace. */
export async function arrangeFourAgents(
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

export function startsOf(events: StubEvent[], pane: AgentPane): { argv: string[]; cwd: string }[] {
  return events.flatMap((event) =>
    event.kind === 'start' && event.paneKey === pane.paneKey
      ? [{ argv: withoutLauncherFlags(event.argv), cwd: event.cwd }]
      : []
  )
}

export function promptsOf(events: StubEvent[], pane: AgentPane): string[] {
  return events.flatMap((event) =>
    event.kind === 'prompt' && event.paneKey === pane.paneKey ? [event.text] : []
  )
}

export async function viewEachHiddenPane(
  page: Page,
  panes: Pane[],
  stubLog: string
): Promise<void> {
  for (const { worktreeId, tabId } of panes) {
    await showTab(page, worktreeId, tabId)
    await waitUntilStubLogStaysQuiet(stubLog, PROMPT_SETTLE_MS)
  }
}

export async function attachOutcome(
  page: Page,
  panes: Pane[],
  stubLog: string,
  mainLog: string[],
  attachmentName = 'reboot-outcome'
): Promise<void> {
  await test.info().attach(attachmentName, {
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
