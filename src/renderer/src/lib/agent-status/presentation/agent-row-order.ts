export const MAX_SAVED_AGENT_RANKS = 1000

export type AgentRankByPaneKey = Readonly<Record<string, number>>

export function orderAgentsByRank(
  paneKeys: readonly string[],
  rankByPaneKey: AgentRankByPaneKey
): readonly string[] {
  const rankOf = (paneKey: string): number => rankByPaneKey[paneKey] ?? Number.MAX_SAFE_INTEGER
  const ordered = paneKeys.toSorted((left, right) => rankOf(left) - rankOf(right))
  return ordered.every((paneKey, index) => paneKey === paneKeys[index]) ? paneKeys : ordered
}

export function rankAgentsInOrder(
  rankByPaneKey: AgentRankByPaneKey,
  orderedPaneKeys: readonly string[]
): Record<string, number> {
  const reordered = new Set(orderedPaneKeys)
  const others = Object.entries(rankByPaneKey).filter(([paneKey]) => !reordered.has(paneKey))
  const ranked = orderedPaneKeys.map((paneKey, index): [string, number] => [paneKey, index + 1])
  return Object.fromEntries([...others, ...ranked].slice(-MAX_SAVED_AGENT_RANKS))
}
