import { useEffect, useRef } from 'react'

type ClosingRow = {
  closeButton: HTMLButtonElement
  nearestRows: readonly HTMLButtonElement[]
}

export function useFocusAfterClose(): (closeButton: HTMLButtonElement) => void {
  const closingRow = useRef<ClosingRow | null>(null)
  useEffect(() => {
    const closing = closingRow.current
    if (!closing || closing.closeButton.isConnected) {
      return
    }
    closingRow.current = null
    if (document.activeElement === document.body) {
      closing.nearestRows.find(({ isConnected }) => isConnected)?.focus()
    }
  })
  return (closeButton) => {
    const card = closeButton.closest('[data-worktree-card-surface]')
    const rows = [...(card?.querySelectorAll<HTMLButtonElement>('[data-card-row-target]') ?? [])]
    const closedIndex = rows.findIndex((row) => row.parentElement?.contains(closeButton))
    closingRow.current = {
      closeButton,
      nearestRows: [...rows.slice(closedIndex + 1), ...rows.slice(0, closedIndex).toReversed()]
    }
  }
}
