import * as z from 'zod'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store/index'
import { useRuntimeHostStatusSelector } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import type { AppState } from '@/store/types'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { createListenerSet } from '#shared/collections/listener-set'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import type { MatchableSettings } from '#shared/rpc-contract/client-ui/client-settings-rpc-results'
import { MATCHED_SIDEBAR_FIELDS, type MatchedSidebar } from '#shared/settings-match/matched-sidebar'
import { pairedComputerOf } from '#shared/settings-match/paired-computer'
import {
  changedMatchedSettings,
  planSettingsMatch
} from '#shared/settings-match/settings-match-plan'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import { createSettingsMatchFollower, type SettingsMatchStatus } from './settings-match-follower'

const OwnStatus = lazyZodSchema(() =>
  z.object({ hostDescriptor: z.looseObject({ installationId: z.string() }).nullish() })
)

export function useMainComputer(source: string): {
  environmentId: string | null
  reachable: boolean
} {
  const environmentId = useAppStoreKey(
    'runtimeEnvironments',
    (environments) => pairedComputerOf(environments, source)?.id ?? null
  )
  const reachable = useRuntimeHostStatusSelector(environmentId, (entry) => Boolean(entry?.status))
  return { environmentId, reachable }
}

function readMatchable(environmentId: string): Promise<MatchableSettings> {
  return callRuntimeRpc(
    { kind: 'environment', environmentId },
    'settings.getMatchable',
    undefined,
    { background: true }
  )
}

export function useComputersPairedWith(environmentId: string | null): {
  loading: boolean
  installations: ReadonlySet<string> | null
} {
  const [read, setRead] = useState<{
    environmentId: string
    installations: ReadonlySet<string> | null
  } | null>(null)
  useEffect(() => {
    if (environmentId === null) {
      return
    }
    let shown = true
    readMatchable(environmentId).then(
      ({ computers }) => {
        if (shown) {
          setRead({ environmentId, installations: new Set(Object.keys(computers)) })
        }
      },
      (error: unknown) => {
        console.error('[settings-match] Failed to read which computers are paired there:', error)
        if (shown) {
          setRead({ environmentId, installations: null })
        }
      }
    )
    return () => {
      shown = false
    }
  }, [environmentId])
  const current = read?.environmentId === environmentId ? read : null
  return {
    loading: environmentId !== null && current === null,
    installations: current?.installations ?? null
  }
}

async function readFromMain(source: string): Promise<MatchableSettings> {
  const main = pairedComputerOf(useAppStore.getState().runtimeEnvironments, source)
  if (!main) {
    throw new Error('The main computer is not paired.')
  }
  return readMatchable(main.id)
}

async function readOwnInstallation(): Promise<string | undefined> {
  const status = await callRuntimeRpc({ kind: 'local' }, 'status.get', {})
  return OwnStatus.safeParse(status).data?.hostDescriptor?.installationId
}

function readOwnSidebar(state: AppState): MatchedSidebar {
  return {
    groupBy: state.groupBy,
    sortBy: state.sortBy,
    projectOrderBy: state.projectOrderBy,
    showWorkspaceHostSections: state.showWorkspaceHostSections,
    hideSleepingWorkspaces: !state.showSleepingWorkspaces,
    showOnlyRunningTerminals: state.showOnlyRunningTerminals,
    alwaysShowDefaultBranchWorkspace: state.alwaysShowDefaultBranchWorkspace,
    hideDefaultBranchWorkspace: state.hideDefaultBranchWorkspace,
    hideAutomationGeneratedWorkspaces: state.hideAutomationGeneratedWorkspaces,
    hideCliCreatedWorkspaces: state.hideCliCreatedWorkspaces,
    hideDetachedHeadWorkspaces: state.hideDetachedHeadWorkspaces,
    worktreeCardProperties: state.worktreeCardProperties,
    agentActivityDisplayMode: state.agentActivityDisplayMode,
    showAgentModels: state.showAgentModels
  }
}

const SIDEBAR_WRITERS: {
  [K in keyof Required<MatchedSidebar>]: (value: NonNullable<MatchedSidebar[K]>) => void
} = {
  groupBy: (value) => appStoreActions.setGroupBy(value),
  sortBy: (value) => appStoreActions.setSortBy(value),
  projectOrderBy: (value) => appStoreActions.setProjectOrderBy(value),
  showWorkspaceHostSections: (value) => appStoreActions.setShowWorkspaceHostSections(value),
  hideSleepingWorkspaces: (value) => appStoreActions.setShowSleepingWorkspaces(!value),
  showOnlyRunningTerminals: (value) => appStoreActions.setShowOnlyRunningTerminals(value),
  alwaysShowDefaultBranchWorkspace: (value) =>
    appStoreActions.setAlwaysShowDefaultBranchWorkspace(value),
  hideDefaultBranchWorkspace: (value) => appStoreActions.setHideDefaultBranchWorkspace(value),
  hideAutomationGeneratedWorkspaces: (value) =>
    appStoreActions.setHideAutomationGeneratedWorkspaces(value),
  hideCliCreatedWorkspaces: (value) => appStoreActions.setHideCliCreatedWorkspaces(value),
  hideDetachedHeadWorkspaces: (value) => appStoreActions.setHideDetachedHeadWorkspaces(value),
  worktreeCardProperties: (value) => appStoreActions.setWorktreeCardProperties(value),
  agentActivityDisplayMode: (value) => appStoreActions.setAgentActivityDisplayMode(value),
  showAgentModels: (value) => appStoreActions.setShowAgentModels(value)
}

function writeSidebarField<K extends keyof MatchedSidebar>(
  sidebar: MatchedSidebar,
  field: K
): void {
  const value = sidebar[field]
  if (value !== undefined && value !== null) {
    SIDEBAR_WRITERS[field](value)
  }
}

let settled: GlobalSettings | null = null

export function forgetSettledSettings(): void {
  settled = null
}

function changedHere(settings: GlobalSettings): (keyof GlobalSettings)[] {
  return settled ? changedMatchedSettings(settled, settings) : []
}

function explainUndoneChange(source: string): void {
  const host = pairedComputerOf(useAppStore.getState().runtimeEnvironments, source)?.name ?? ''
  toast.info(
    translate(
      'settings.general.matchComputer.changedBack',
      'This computer matches {{host}}. Change that setting there.',
      { host }
    ),
    { id: 'settings-match-changed-back' }
  )
}

async function applyFromMain(main: MatchableSettings, source: string): Promise<void> {
  const ownInstallation = await readOwnInstallation()
  const state = useAppStore.getState()
  if (!state.settings || state.settings.settingsMatchSource !== source) {
    return
  }
  const hostIdByInstallation = new Map<string, ExecutionHostId>(
    state.runtimeEnvironments.flatMap(({ id, installationId }) =>
      installationId && pairedComputerOf(state.runtimeEnvironments, installationId)
        ? [[installationId, toRuntimeExecutionHostId(id)]]
        : []
    )
  )
  if (ownInstallation) {
    hostIdByInstallation.set(ownInstallation, LOCAL_EXECUTION_HOST_ID)
  }
  const plan = planSettingsMatch({
    main,
    mainId: source,
    own: state.settings,
    ownSidebar: readOwnSidebar(state),
    platform: window.api.platform.get().platform,
    hostIdByInstallation
  })
  for (const field of MATCHED_SIDEBAR_FIELDS) {
    writeSidebarField(plan.sidebar, field)
  }
  const undone = changedHere(state.settings).some((key) => key in plan.settings)
  if (Object.keys(plan.settings).length > 0) {
    await appStoreActions.updateSettingsOrThrow(plan.settings)
  }
  const settings = useAppStore.getState().settings
  settled = settings?.settingsMatchSource === source ? settings : null
  if (undone) {
    explainUndoneChange(source)
  }
}

const statusListeners = createListenerSet()
let shownStatus: SettingsMatchStatus = 'matching'
const readStatus = (): SettingsMatchStatus => shownStatus

export const { matchNow: matchSettingsNow } = createSettingsMatchFollower({
  source: () => useAppStore.getState().settings?.settingsMatchSource ?? null,
  read: readFromMain,
  apply: applyFromMain,
  onStatus: (status) => {
    shownStatus = status
    statusListeners.notify()
  }
})

export function matchAfterChangeHere(settings: GlobalSettings): void {
  if (changedHere(settings).length > 0) {
    void matchSettingsNow()
  }
}

export function useSettingsMatchStatus(): SettingsMatchStatus {
  return useSyncExternalStore(statusListeners.subscribe, readStatus, readStatus)
}
