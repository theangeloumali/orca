import { useCallback, useState, useSyncExternalStore } from 'react'
import { useShallow } from '@/store/shallow'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { useRuntimeStatusByEnvironmentId } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { useNow } from '@/lib/window-activity/use-now'
import { useBotHiddenWorktreeIdentities } from '@/components/bots/workspaces/use-bot-listed-worktree-identities'
import {
  readHiddenVmCheckouts,
  subscribeHiddenVmCheckouts
} from '@/runtime/ephemeral-vm/vm-create-hidden-checkouts'
import { useAgentSendTargetWorktreeId } from '../listing/use-agent-send-target'
import {
  ACTIVE_ONLY_SUMMARY_FIELDS,
  createActiveOnlySummarySelector,
  type ActiveOnlySummaryState
} from './active-only-summary-selector'
import type { ActiveOnlySummary } from './active-only-project-summary'

/** Counts for the Active only status line; same 30s clock as the agent badges so they expire together. */
export function useActiveOnlySummary(): ActiveOnlySummary {
  const now = useNow(30_000)
  const botListed = useBotHiddenWorktreeIdentities()
  const hiddenVmCheckouts = useSyncExternalStore(subscribeHiddenVmCheckouts, readHiddenVmCheckouts)
  const agentSendTarget = useAgentSendTargetWorktreeId()
  const [select] = useState(createActiveOnlySummarySelector)
  const statuses = useRuntimeStatusByEnvironmentId()
  const selector = useCallback(
    (state: ActiveOnlySummaryState) =>
      select(state, { now, statuses, hiddenVmCheckouts, botListed, agentSendTarget }),
    [select, now, statuses, hiddenVmCheckouts, botListed, agentSendTarget]
  )
  return useAppStoreFields(ACTIVE_ONLY_SUMMARY_FIELDS, useShallow(selector))
}
