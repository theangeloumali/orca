// A macOS reboot SIGTERMs the PTY daemon, then kills everything, and the next launch reads a new OS boot id;
// every agent pane should come back by itself: both resume their conversation, and only the one that was
// mid-turn is told to continue.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import type { ElectronApplication } from '@stablyai/playwright-test'
import { test, expect } from './helpers/orca-app'
import { TEST_REPO_PATH_FILE } from './global-setup'
import { waitForSessionReady } from '../e2e/desktop/renderer-probes/store'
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
  startsOf,
  type AgentPane
} from './helpers/four-agent-panes'

// The time a background agent gets to come back with no view, click or focus.
// The boot id each launch reads; the reboot changes it, as the OS does.
const FIRST_BOOT = 'boot-1'
const REBOOTED_BOOT = 'boot-2'
const RESUME_WINDOW_MS = 60_000
// Long enough for a resumed agent to be handed its follow-up prompt, if any is coming.
const PROMPT_SETTLE_MS = 10_000

/** The pid plus every descendant, read before anything dies so nothing is reparented out of reach. */
function processTree(rootPid: number): number[] {
  const childrenByParent = new Map<number, number[]>()
  for (const line of execFileSync('ps', ['-eo', 'pid=,ppid='], {
    encoding: 'utf8'
  }).split('\n')) {
    const [pid, ppid] = line.trim().split(/\s+/).map(Number)
    if (Number.isInteger(pid) && Number.isInteger(ppid)) {
      childrenByParent.set(ppid!, [...(childrenByParent.get(ppid!) ?? []), pid!])
    }
  }
  const tree = [rootPid]
  for (let index = 0; index < tree.length; index += 1) {
    tree.push(...(childrenByParent.get(tree[index]!) ?? []))
  }
  return tree
}

/** A macOS reboot: launchd SIGTERMs the daemon, then everything dies. */
async function simulateReboot(app: ElectronApplication, userDataDir: string): Promise<void> {
  const daemonPid = readDaemonPid(userDataDir)
  const appPid = app.process().pid
  if (!appPid || !isAlive(daemonPid)) {
    throw new Error('the test-owned app or daemon is not running')
  }
  const daemonTree = processTree(daemonPid)
  const appTree = processTree(appPid).filter((pid) => !daemonTree.includes(pid))
  const victims = new Set([...daemonTree, ...appTree])
  const kill = (pids: Iterable<number>, signal: NodeJS.Signals): void => {
    for (const pid of pids) {
      try {
        process.kill(pid, signal)
      } catch {
        // Already gone.
      }
    }
  }
  // The app dies with the daemon's SIGTERM, as at a reboot, so it cannot respawn the daemon it just lost.
  kill([daemonPid], 'SIGTERM')
  kill(appTree, 'SIGKILL')
  await expect.poll(() => isAlive(daemonPid), { timeout: 15_000 }).toBe(false)
  kill(victims, 'SIGKILL')
  await expect.poll(() => [...victims].filter(isAlive), { timeout: 10_000 }).toEqual([])
  // Playwright's close can hang on a process it did not end itself.
  await Promise.race([
    app.close().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 5_000))
  ])
}

test('after a reboot every agent pane resumes by itself, shown or not, and only mid-turn ones are told to continue', async (// oxlint-disable-next-line no-empty-pattern -- Playwright's second fixture arg is testInfo; the first must be an object destructure to opt out of the default fixture set.
{}, testInfo) => {
  test.skip(process.platform === 'win32', 'Uses POSIX SIGKILL and a node shebang agent')
  test.setTimeout(360_000)
  const repoPath = readFileSync(TEST_REPO_PATH_FILE, 'utf-8').trim()
  if (!repoPath || !existsSync(repoPath)) {
    test.skip(true, 'Global setup did not produce a seeded test repo')
    return
  }
  const stub = writeLoggingStubClaude(testInfo.outputPath())
  const mainLog: string[] = []
  const session = createRestartSession(testInfo)
  let app: ElectronApplication | null = null
  try {
    const first = await session.launch({
      onStderr: (text) => mainLog.push(text),
      extraEnv: { ORCA_E2E_BOOT_IDENTITY: FIRST_BOOT }
    })
    app = first.app
    const page = first.page
    const { worktreeId, tabId, scenarios } = await arrangeFourAgents(
      page,
      repoPath,
      stub,
      session.userDataDir
    )

    await simulateReboot(app, session.userDataDir)
    app = null
    writeFileSync(stub.log, '')

    const second = await session.launch({
      onStderr: (text) => mainLog.push(text),
      extraEnv: { ORCA_E2E_BOOT_IDENTITY: REBOOTED_BOOT }
    })
    app = second.app
    await waitForSessionReady(second.page)
    await expect
      .poll(() => readStubEvents(stub.log).filter((event) => event.kind === 'start').length, {
        timeout: RESUME_WINDOW_MS
      })
      .toBeGreaterThanOrEqual(scenarios.length)
      .catch(() => {})
    await second.page.waitForTimeout(PROMPT_SETTLE_MS)

    const events = readStubEvents(stub.log)
    const starts = (pane: AgentPane) => startsOf(events, pane)
    const prompts = (pane: AgentPane) => promptsOf(events, pane)
    const shownAfterRelaunch = await second.page.evaluate(() => {
      const state = window.__store!.getState()
      return [state.activeWorktreeId, state.activeTabId]
    })
    await testInfo.attach('reboot-diagnostics', {
      body: JSON.stringify(
        {
          panes: Object.fromEntries(scenarios.map(({ name, pane }) => [name, pane.paneKey])),
          shownAfterRelaunch,
          events,
          diagnostics: await paneDiagnostics(
            second.page,
            scenarios.map(({ pane }) => pane.paneKey)
          ),
          mainLog: mainLog
            .join('')
            .split('\n')
            .filter((line) => /resume|pty\]|agent/i.test(line))
        },
        null,
        2
      ),
      contentType: 'application/json'
    })

    // No click, focus or workspace switch happened: the window still shows A and B.
    expect
      .soft(shownAfterRelaunch, 'relaunch shows the tab shown before')
      .toEqual([worktreeId, tabId])
    for (const { name, pane, state, cwd } of scenarios) {
      expect
        .soft(starts(pane), `pane ${name} relaunched the stub with --resume in its cwd`)
        .toEqual([{ argv: ['--resume', pane.sessionId], cwd }])
      expect
        .soft(
          prompts(pane),
          `pane ${name} got ${state === 'working' ? 'exactly one continue prompt' : 'no prompt'}`
        )
        .toHaveLength(state === 'working' ? 1 : 0)
    }
  } finally {
    await session.dispose(app ?? undefined)
  }
})
