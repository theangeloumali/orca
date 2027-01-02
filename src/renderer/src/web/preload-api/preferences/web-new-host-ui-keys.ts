import type { PreloadApi } from '../../../../../preload/api-types'

export type UIUpdates = Parameters<PreloadApi['ui']['set']>[0]

const KEYS_OLDER_HOSTS_REJECT = [
  'sidebarThreadsSizedWithoutProjects',
  'agentRankByPaneKey'
] as const satisfies readonly (keyof UIUpdates)[]

export function sendNewHostUiKeysApart(
  updates: UIUpdates,
  send: (updates: UIUpdates) => Promise<unknown>
): Promise<unknown> {
  const known = { ...updates }
  const separateWrites: UIUpdates[] = []
  for (const key of KEYS_OLDER_HOSTS_REJECT) {
    if (updates[key] !== undefined) {
      separateWrites.push({ [key]: updates[key] })
      delete known[key]
    }
  }
  const writes = Object.keys(known).length > 0 ? [known, ...separateWrites] : separateWrites
  return writes.length > 0 ? Promise.all(writes.map(send)) : send(updates)
}
