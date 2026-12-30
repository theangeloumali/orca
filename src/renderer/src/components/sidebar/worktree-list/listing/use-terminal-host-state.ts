import { useShallow } from '@/store/shallow'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import type { TerminalHostState } from '@/lib/workspace/sidebar-visibility/live-terminal-on-host'

/** The store fields Live reads to place each PTY on its machine. */
export function useTerminalHostState(): TerminalHostState {
  return useAppStoreFields(
    ['repos', 'worktreesByRepo', 'wslHostStatuses'],
    useShallow((s) => ({
      repos: s.repos,
      worktreesByRepo: selectWorktreesByRepo(s),
      wslHostStatuses: s.wslHostStatuses
    }))
  )
}
