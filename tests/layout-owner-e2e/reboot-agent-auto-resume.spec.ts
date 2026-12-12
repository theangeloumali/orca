// A macOS reboot SIGTERMs the PTY daemon, then kills everything, and the next launch reads a new OS boot id;
// every agent pane should come back by itself: both resume their conversation, and only the one that was
// mid-turn is told to continue.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { ElectronApplication, Page } from '@stablyai/playwright-test'
import { test, expect } from './helpers/orca-app'
import { TEST_REPO_PATH_FILE } from './global-setup'
import { isRecord } from '../../src/shared/agent-status/child-work/agent-status-child-work-value-guards'
import { readPersistedProfileState } from './helpers/persisted-profile-state'
import {
  execInTerminal,
  splitActiveTerminalPane,
  waitForActiveTerminalManager,
  waitForPaneCount
} from './helpers/terminal'
import {
  ensureTerminalVisible,
  switchToWorktree,
  waitForActiveWorktree,
  waitForSessionReady
} from './helpers/store'
import { attachRepoAndOpenTerminal, createRestartSession } from './helpers/orca-restart'
import { createHostRendererTerminalTab } from './helpers/host-created-terminal-retention-oracle'
import { PROTOCOL_VERSION } from '../../src/main/daemon/protocol/daemon-protocol-version'
import {
  readStubEvents,
  writeLoggingStubClaude
} from '../e2e/agents/session-fixtures/logging-stub-claude'

// The time a background agent gets to come back with no view, click or focus.
// The boot id each launch reads; the reboot changes it, as the OS does.
const FIRST_BOOT = 'boot-1'
const REBOOTED_BOOT = 'boot-2'
const RESUME_WINDOW_MS = 60_000
// Long enough for a resumed agent to be handed its follow-up prompt, if any is coming.
const PROMPT_SETTLE_MS = 10_000

type AgentPane = { paneKey: string; ptyId: string; sessionId: string }
function readDaemonPid(userDataDir: string): number {
  const raw = readFileSync(
    path.join(userDataDir, 'daemon', `daemon-v${PROTOCOL_VERSION}.pid`),
    'utf8'
  )
  const parsed: unknown = JSON.parse(raw)
  const pid = parsed && typeof parsed === 'object' && 'pid' in parsed ? parsed.pid : undefined
  if (typeof pid !== 'number') {
    throw new Error(`Daemon pid file did not contain a numeric pid: ${raw}`)
  }
  return pid
}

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

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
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

async function readPaneKeys(
  page: Page,
  tabId: string
): Promise<{ paneKey: string; ptyId: string }[]> {
  return page.evaluate((id) => {
    const layout = window.__store?.getState().terminalLayoutsByTabId[id]
    const leaves: { paneKey: string; ptyId: string }[] = []
    const walk = (node: NonNullable<typeof layout>['root']): void => {
      if (!node) {
        return
      }
      if (node.type === 'leaf') {
        leaves.push({
          paneKey: `${id}:${node.leafId}`,
          ptyId: layout?.ptyIdsByLeafId?.[node.leafId] ?? ''
        })
        return
      }
      walk(node.first)
      walk(node.second)
    }
    walk(layout?.root ?? null)
    return leaves
  }, tabId)
}

async function reportClaudeTurn(
  page: Page,
  worktreeId: string,
  pane: AgentPane,
  state: 'working' | 'done',
  cwd: string
): Promise<void> {
  await page.evaluate(
    ({ paneKey, wtId, sessionId, state, cwd }) => {
      window.__store
        ?.getState()
        .setAgentStatus(
          paneKey,
          { state, prompt: 'refactor the parser', agentType: 'claude' },
          'Claude Code',
          undefined,
          { worktreeId: wtId },
          { providerSession: { key: 'session_id', id: sessionId, cwd } }
        )
    },
    {
      paneKey: pane.paneKey,
      wtId: worktreeId,
      sessionId: pane.sessionId,
      state,
      cwd
    }
  )
}

type PersistedRecord = {
  state?: unknown
  origin?: unknown
  providerSession?: { id?: unknown }
}

const recordOf = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {})

function persistedWorkspaceSession(userDataDir: string): Record<string, unknown> {
  return recordOf(readPersistedProfileState(userDataDir).workspaceSession)
}

function persistedRecords(userDataDir: string): Record<string, PersistedRecord> {
  const saved = recordOf(persistedWorkspaceSession(userDataDir).sleepingAgentSessionsByPaneKey)
  return Object.fromEntries(
    Object.entries(saved).map(([paneKey, value]) => {
      const { state, origin, providerSession } = recordOf(value)
      return [paneKey, { state, origin, providerSession: { id: recordOf(providerSession).id } }]
    })
  )
}

async function paneDiagnostics(page: Page, paneKeys: string[]) {
  return page.evaluate((keys) => {
    const state = window.__store!.getState()
    return keys.map((paneKey) => {
      const live = state.agentStatusByPaneKey.get(paneKey)
      const saved = state.sleepingAgentSessionsByPaneKey[paneKey]
      const tabId = paneKey.split(':')[0]!
      return {
        paneKey,
        live: live ? { state: live.state, agent: live.agentType } : null,
        saved: saved ? { state: saved.state, origin: saved.origin, agent: saved.agent } : null,
        pendingStartup: state.pendingStartupByTabId[tabId]?.command ?? null
      }
    })
  }, paneKeys)
}

async function createWorktree(page: Page, name: string): Promise<string> {
  return page.evaluate(async (worktreeName) => {
    const state = window.__store!.getState()
    const repoId = state.allWorktrees()[0]?.repoId
    if (!repoId) {
      throw new Error('seed repo was not loaded')
    }
    return (await state.createWorktree(repoId, worktreeName, undefined, 'skip')).worktree.id
  }, name)
}

async function readWorktreePath(page: Page, worktreeId: string): Promise<string> {
  const worktreePath = await page.evaluate(
    (id) =>
      window
        .__store!.getState()
        .allWorktrees()
        .find((worktree) => worktree.id === id)?.path ?? null,
    worktreeId
  )
  if (!worktreePath) {
    throw new Error(`worktree ${worktreeId} has no path`)
  }
  return realpathSync(worktreePath)
}

async function showTab(page: Page, worktreeId: string, tabId: string): Promise<void> {
  await switchToWorktree(page, worktreeId)
  await page.evaluate((id) => {
    const store = window.__store!.getState()
    store.setActiveTab(id)
    store.setActiveTabType('terminal', store.activeWorktreeId)
  }, tabId)
}

/** The tab's only pane, once its PTY is running. */
async function readSinglePane(
  page: Page,
  tabId: string
): Promise<{ paneKey: string; ptyId: string }> {
  await expect
    .poll(async () => (await readPaneKeys(page, tabId)).map((pane) => Boolean(pane.ptyId)), {
      timeout: 30_000
    })
    .toEqual([true])
  return (await readPaneKeys(page, tabId))[0]!
}

type Scenario = {
  name: string
  pane: AgentPane
  worktreeId: string
  state: 'working' | 'done'
  cwd: string
}
type ScenarioSeed = Omit<Scenario, 'pane'> & { split: Omit<AgentPane, 'sessionId'> }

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
    const worktreeId = await attachRepoAndOpenTerminal(page, repoPath)
    await waitForSessionReady(page)
    await waitForActiveWorktree(page)
    await ensureTerminalVisible(page)
    await waitForActiveTerminalManager(page, 30_000)
    await waitForPaneCount(page, 1, 30_000)
    await page.evaluate(
      (command) =>
        window.__store!.getState().updateSettings({ agentCmdOverrides: { claude: command } }),
      stub.command
    )
    await splitActiveTerminalPane(page, 'vertical')
    await waitForPaneCount(page, 2, 30_000)
    const tabId = await page.evaluate(
      (wtId) => window.__store!.getState().tabsByWorktree[wtId]![0]!.id,
      worktreeId
    )
    await expect
      .poll(async () => (await readPaneKeys(page, tabId)).every((pane) => pane.ptyId))
      .toBe(true)
    const stamp = Date.now()
    const [splitA, splitB] = await readPaneKeys(page, tabId)
    // C: a second tab of this workspace, left hidden behind the first.
    const tabC = await createHostRendererTerminalTab(page, worktreeId)
    const splitC = await readSinglePane(page, tabC)
    // D: another workspace, not the one shown at relaunch.
    const worktreeD = await createWorktree(page, `reboot-bg-${stamp}`)
    const tabD = await createHostRendererTerminalTab(page, worktreeD)
    const splitD = await readSinglePane(page, tabD)
    const worktreeDPath = await readWorktreePath(page, worktreeD)

    const seeds: ScenarioSeed[] = [
      {
        name: 'A (shown, working)',
        split: splitA!,
        worktreeId,
        state: 'working',
        cwd: repoPath
      },
      {
        name: 'B (shown, done)',
        split: splitB!,
        worktreeId,
        state: 'done',
        cwd: repoPath
      },
      {
        name: 'C (hidden tab, working)',
        split: splitC,
        worktreeId,
        state: 'working',
        cwd: repoPath
      },
      {
        name: 'D (other workspace, done)',
        split: splitD,
        worktreeId: worktreeD,
        state: 'done',
        cwd: worktreeDPath
      }
    ]
    const scenarios: Scenario[] = seeds.map(({ split, ...rest }, index) => ({
      ...rest,
      pane: { ...split, sessionId: `reboot-${'abcd'[index]}-${stamp}` }
    }))

    for (const { pane } of scenarios) {
      await execInTerminal(page, pane.ptyId, stub.command)
    }
    await expect
      .poll(() => readStubEvents(stub.log).filter((event) => event.kind === 'start').length, {
        timeout: 30_000
      })
      .toBeGreaterThanOrEqual(scenarios.length)
    for (const scenario of scenarios) {
      await reportClaudeTurn(page, scenario.worktreeId, scenario.pane, scenario.state, scenario.cwd)
    }
    await showTab(page, worktreeId, tabId)
    // A reboot only keeps what was already on disk, including which tab was shown.
    await expect
      .poll(
        () => {
          const persisted = persistedWorkspaceSession(session.userDataDir)
          const records = persistedRecords(session.userDataDir)
          return {
            shown: [persisted.activeWorktreeId, persisted.activeTabId],
            records: scenarios.map(({ pane }) => records[pane.paneKey]?.state ?? null)
          }
        },
        {
          timeout: 30_000,
          message: 'the agents and shown tab never reached disk'
        }
      )
      .toEqual({
        shown: [worktreeId, tabId],
        records: scenarios.map(({ state }) => state)
      })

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
    const starts = (pane: AgentPane) =>
      events.flatMap((event) =>
        event.kind === 'start' && event.paneKey === pane.paneKey
          ? [{ argv: event.argv.slice(-2), cwd: event.cwd }]
          : []
      )
    const prompts = (pane: AgentPane) =>
      events.flatMap((event) =>
        event.kind === 'prompt' && event.paneKey === pane.paneKey ? [event.text] : []
      )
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
