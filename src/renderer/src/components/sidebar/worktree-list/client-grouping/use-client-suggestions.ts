import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { HostSectionRow } from '#shared/sidebar-list/hosts/host-section-rows'
import {
  suggestClientGroups,
  type MachineClientSuggestions
} from '#shared/sidebar-list/project-groups/client-suggestions'
import {
  getClientGroupingHintRows,
  insertClientGroupingHintRows
} from './client-grouping-hint-rows'

export function useClientSuggestions(): MachineClientSuggestions[] {
  const repos = useAppStoreKey('repos')
  const projectGroups = useAppStoreKey('projectGroups')
  return useMemo(() => suggestClientGroups({ repos, projectGroups }), [repos, projectGroups])
}

export function useClientGroupingHintRows(rows: HostSectionRow[]): HostSectionRow[] {
  const sections = useClientSuggestions()
  const dismissedKey = useAppStoreKey('dismissedClientSuggestionsKey')
  const hints = useMemo(
    () => getClientGroupingHintRows(sections, dismissedKey),
    [sections, dismissedKey]
  )
  return useMemo(() => insertClientGroupingHintRows(rows, hints), [rows, hints])
}
