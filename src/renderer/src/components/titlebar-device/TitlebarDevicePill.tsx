import type { CSSProperties } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useActiveWorktree } from '@/store/workspaces/selection/use-selected-worktree'
import { useRepoById } from '@/store/repos/use-repository-catalog'
import { useSidebarDrawnHosts } from '@/components/sidebar/worktree-list/rows/sidebar-drawn-hosts'
import { translateHostDisplayLabel } from '@/runtime/hosts/display/execution-host-label'
import { resolveTitlebarDevice } from './titlebar-device-host'

export function TitlebarDevicePill(): React.JSX.Element | null {
  const drawn = useSidebarDrawnHosts()
  const hostSettingOverrides = useAppStoreKey(
    'settings',
    (settings) => settings?.hostSettingOverrides
  )
  const worktree = useActiveWorktree()
  const repo = useRepoById(worktree?.repoId ?? null) ?? undefined
  const device = resolveTitlebarDevice(worktree ? { worktree, repo } : null, drawn, {
    hostSettingOverrides
  })
  if (!device) {
    return null
  }
  const hostColor: (CSSProperties & { '--host-color': string }) | undefined = device.color
    ? { '--host-color': device.color }
    : undefined
  return (
    <span
      className="titlebar-device-pill ml-2 inline-flex h-5 min-w-0 max-w-40 shrink items-center gap-1.5 rounded-full border border-border px-2 text-[11px] font-medium leading-none"
      style={hostColor}
    >
      {device.color ? (
        <span
          aria-hidden="true"
          className="size-2 shrink-0 rounded-full"
          style={{ backgroundColor: device.color }}
        />
      ) : null}
      <span className="truncate">{translateHostDisplayLabel(device.host)}</span>
    </span>
  )
}
