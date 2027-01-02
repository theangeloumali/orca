import { create } from 'zustand'

const useExpandedLists = create<{ listKeys: ReadonlySet<string> }>(() => ({ listKeys: new Set() }))

export function useRememberedExpansion(listKey: string): [expanded: boolean, toggle: () => void] {
  const expanded = useExpandedLists(({ listKeys }) => listKeys.has(listKey))
  const toggle = (): void => {
    const listKeys = new Set(useExpandedLists.getState().listKeys)
    if (!listKeys.delete(listKey)) {
      listKeys.add(listKey)
    }
    useExpandedLists.setState({ listKeys })
  }
  return [expanded, toggle]
}

export function forgetExpandedListsForTests(): void {
  useExpandedLists.setState({ listKeys: new Set() })
}
