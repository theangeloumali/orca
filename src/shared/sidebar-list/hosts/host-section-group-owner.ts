import type { ExecutionHostId } from '../../execution-host/execution-host'
import type { Row } from '../row-types'
import { getProjectGroupExecutionHostIdForRows } from './host-filtering'

type HeaderRow = Extract<Row, { type: 'header' }>

/** The machine a project-group header belongs to; null for project, lane and "Ungrouped" headers. */
function getGroupHeaderOwnerHostId(
  row: Row,
  defaultHostId: ExecutionHostId
): ExecutionHostId | null {
  if (row.type !== 'header' || row.repo || !row.projectGroup || row.projectGroup.id === null) {
    return null
  }
  return getProjectGroupExecutionHostIdForRows(row.projectGroup, defaultHostId)
}

/** Pending headers that may head a host's rows: another machine's group never does (#29535).
 *  Same array per host while the pending path is unchanged, so the path cache keeps hitting. */
export function createHostPendingRowsCache(defaultHostId: ExecutionHostId) {
  const byHostId = new Map<ExecutionHostId, { pending: readonly HeaderRow[]; rows: HeaderRow[] }>()
  return (pending: readonly HeaderRow[], hostId: ExecutionHostId): HeaderRow[] => {
    let cached = byHostId.get(hostId)
    if (cached?.pending !== pending) {
      const rows = pending.filter((row) => {
        const ownerHostId = getGroupHeaderOwnerHostId(row, defaultHostId)
        return ownerHostId === null || ownerHostId === hostId
      })
      cached = { pending, rows }
      byHostId.set(hostId, cached)
    }
    return cached.rows
  }
}
