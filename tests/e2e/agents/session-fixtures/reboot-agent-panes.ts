// Reboot fixtures: four agent panes across tabs and workspaces, and what of them reached disk.
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, type Page } from '@stablyai/playwright-test'
import { switchToWorktree } from '../../desktop/renderer-probes/store'
import { readPersistedProfileState } from '../../desktop/electron-fixtures/persisted-profile-state'
import { isRecord } from '../../../../src/shared/agent-status/child-work/agent-status-child-work-value-guards'

const recordOf = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {})

export type AgentPane = { paneKey: string; ptyId: string; sessionId: string }

/** A profile saved before the setting existed keeps resume-on-restart off, so the seed opts in. */
export function enableResumeWorkOnRestart(userDataDir: string): void {
  const file = path.join(userDataDir, 'orca-data.json')
  const profile = recordOf(JSON.parse(readFileSync(file, 'utf8')))
  const settings = { ...recordOf(profile.settings), nativeChatResumeWorkOnRestart: true }
  writeFileSync(file, `${JSON.stringify({ ...profile, settings }, null, 2)}\n`)
}

/** Live status, saved record and queued startup command per pane, for failure reports. */
export async function paneDiagnostics(page: Page, paneKeys: string[]): Promise<unknown[]> {
  return page.evaluate((keys) => {
    const state = window.__store!.getState()
    return keys.map((paneKey) => {
      const live = state.agentStatusByPaneKey.get(paneKey)
      const saved = state.sleepingAgentSessionsByPaneKey[paneKey]
      return {
        paneKey,
        live: live ? { state: live.state, agent: live.agentType } : null,
        saved: saved ? { state: saved.state, origin: saved.origin, agent: saved.agent } : null,
        pendingStartup: state.pendingStartupByTabId[paneKey.split(':')[0]!]?.command ?? null
      }
    })
  }, paneKeys)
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

/** Opens a new terminal tab in the workspace and shows it; the caller decides what stays shown. */
export async function openTerminalTab(page: Page, worktreeId: string): Promise<string> {
  return page.evaluate((id) => {
    const store = window.__store!.getState()
    store.setActiveView('terminal')
    store.setActiveWorktree(id)
    const tab = window.__store!.getState().createTab(id)
    window.__store!.getState().setActiveTab(tab.id)
    window.__store!.getState().setActiveTabType('terminal', id)
    return tab.id
  }, worktreeId)
}

export async function showTab(page: Page, worktreeId: string, tabId: string): Promise<void> {
  await switchToWorktree(page, worktreeId)
  await page.evaluate((id) => {
    const store = window.__store!.getState()
    store.setActiveTab(id)
    store.setActiveTabType('terminal', store.activeWorktreeId)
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
    { paneKey: pane.paneKey, wtId: worktreeId, sessionId: pane.sessionId, state, cwd }
  )
}

/** The persisted shown workspace and tab, each pane's persisted agent state, and whether its tab and leaf are laid out. */
export function readPersistedAgents(
  userDataDir: string,
  paneKeys: string[]
): { shown: unknown[]; states: unknown[]; laidOut: boolean[] } {
  const session = recordOf(readPersistedProfileState(userDataDir).workspaceSession)
  const savedAgents = recordOf(session.sleepingAgentSessionsByPaneKey)
  const layouts = recordOf(session.terminalLayoutsByTabId)
  const tabIds = new Set(
    Object.values(recordOf(session.tabsByWorktree)).flatMap((tabs) =>
      Array.isArray(tabs) ? tabs.map((tab) => recordOf(tab).id) : []
    )
  )
  return {
    shown: [session.activeWorktreeId, session.activeTabId],
    states: paneKeys.map((key) => recordOf(savedAgents[key]).state ?? null),
    // A tab still unsaved at the stop comes back under a new id, so its pane key would not match.
    laidOut: paneKeys.map((key) => {
      const [tabId, leafId] = key.split(':')
      const layout = layouts[tabId!]
      return (
        tabIds.has(tabId) && layout !== undefined && JSON.stringify(layout).includes(`"${leafId}"`)
      )
    })
  }
}
