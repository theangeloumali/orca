import { startDesktopAgentHooks as startManagedDesktopAgentHooks } from '../agent-hooks/installation/managed-agent-hook-startup'
import { IS_ORCA_DEV_APP } from '#shared/fork/orca-dev-app-flag'

type DesktopAgentHookHost = Omit<
  Parameters<typeof startManagedDesktopAgentHooks>[0],
  'installManagedHooks'
>

export function startDesktopAgentHooks(
  host: DesktopAgentHookHost,
  isDevApp = IS_ORCA_DEV_APP
): void {
  if (isDevApp) {
    return
  }
  startManagedDesktopAgentHooks({ ...host, installManagedHooks: true })
}
