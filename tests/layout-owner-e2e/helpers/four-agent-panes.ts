// Four agents over a shown split, a hidden tab and another workspace, shared by the restart specs.
import { readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@stablyai/playwright-test'
import { expect } from './orca-app'
import { isRecord } from '../../../src/shared/agent-status/child-work/agent-status-child-work-value-guards'
import { readPersistedProfileState } from './persisted-profile-state'
import {
  execInTerminal,
  splitActiveTerminalPane,
  waitForActiveTerminalManager,
  waitForPaneCount
} from './terminal'
import {
  ensureTerminalVisible,
  switchToWorktree,
  waitForActiveWorktree,
  waitForSessionReady
} from './store'
import { attachRepoAndOpenTerminal } from './orca-restart'
import { createHostRendererTerminalTab } from './host-created-terminal-retention-oracle'
import { PROTOCOL_VERSION } from '../../../src/main/daemon/protocol/daemon-protocol-version'
import {
  readStubEvents,
  type StubEvent
} from '../../e2e/agents/session-fixtures/logging-stub-claude'

export type AgentPane = { paneKey: string; ptyId: string; sessionId: string }
export function readDaemonPid(userDataDir: string): number {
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

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export async function readPaneKeys(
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

export async function reportClaudeTurn(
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

export type PersistedRecord = {
  state?: unknown
  origin?: unknown
  providerSession?: { id?: unknown }
}

export const recordOf = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {})

export function persistedWorkspaceSession(userDataDir: string): Record<string, unknown> {
  return recordOf(readPersistedProfileState(userDataDir).workspaceSession)
}

export function persistedRecords(userDataDir: string): Record<string, PersistedRecord> {
  const saved = recordOf(persistedWorkspaceSession(userDataDir).sleepingAgentSessionsByPaneKey)
  return Object.fromEntries(
    Object.entries(saved).map(([paneKey, value]) => {
      const { state, origin, providerSession } = recordOf(value)
      return [paneKey, { state, origin, providerSession: { id: recordOf(providerSession).id } }]
    })
  )
}

export async function paneDiagnostics(page: Page, paneKeys: string[]) {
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

export async function createWorktree(page: Page, name: string): Promise<string> {
  return page.evaluate(async (worktreeName) => {
    const state = window.__store!.getState()
    const repoId = state.allWorktrees()[0]?.repoId
    if (!repoId) {
      throw new Error('seed repo was not loaded')
    }
    return (await state.createWorktree(repoId, worktreeName, undefined, 'skip')).worktree.id
  }, name)
}

export async function readWorktreePath(page: Page, worktreeId: string): Promise<string> {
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

export async function showTab(page: Page, worktreeId: string, tabId: string): Promise<void> {
  await switchToWorktree(page, worktreeId)
  await page.evaluate((id) => {
    const store = window.__store!.getState()
    store.setActiveTab(id)
    store.setActiveTabType('terminal', store.activeWorktreeId)
  }, tabId)
}

/** The tab's only pane, once its PTY is running. */
export async function readSinglePane(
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

export type Scenario = {
  name: string
  pane: AgentPane
  worktreeId: string
  state: 'working' | 'done'
  cwd: string
}
export type ScenarioSeed = Omit<Scenario, 'pane'> & { split: Omit<AgentPane, 'sessionId'> }

export function startsOf(events: StubEvent[], pane: AgentPane): { argv: string[]; cwd: string }[] {
  return events.flatMap((event) =>
    event.kind === 'start' && event.paneKey === pane.paneKey
      ? [{ argv: event.argv.slice(-2), cwd: event.cwd }]
      : []
  )
}

export function promptsOf(events: StubEvent[], pane: AgentPane): string[] {
  return events.flatMap((event) =>
    event.kind === 'prompt' && event.paneKey === pane.paneKey ? [event.text] : []
  )
}

/** A and B split the shown tab, C a hidden tab beside it, D another workspace; waits until all reach disk. */
export async function arrangeFourAgents(
  page: Page,
  repoPath: string,
  stub: { command: string; log: string },
  userDataDir: string
): Promise<{ worktreeId: string; tabId: string; scenarios: Scenario[] }> {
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
        const persisted = persistedWorkspaceSession(userDataDir)
        const records = persistedRecords(userDataDir)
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
  return { worktreeId, tabId, scenarios }
}
