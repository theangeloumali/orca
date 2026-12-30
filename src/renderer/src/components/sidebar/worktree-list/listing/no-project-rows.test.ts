import { expect, it } from 'vitest'
import type {
  HostSectionOption,
  HostSectionRow
} from '#shared/sidebar-list/hosts/host-section-rows'
import { makeFolderWorkspace } from '../../workspace-creation/folder/folder-workspace-composer-submit-fixtures'
import { mergeNoProjectRows } from './no-project-rows'

const machine = (id: HostSectionOption['id'], label: string): HostSectionOption => ({
  id,
  kind: id === 'local' ? 'local' : 'runtime',
  label,
  detail: '',
  health: 'available'
})

it('gives a machine that lists only threads the same default owner as every other machine', () => {
  const hostOptions = [machine('local', 'This Mac'), machine('runtime:m5', 'M5 Max')]
  const rows: HostSectionRow[] = [
    {
      ...machine('runtime:m5', 'M5 Max'),
      type: 'host-header',
      key: 'host:runtime:m5',
      hostId: 'runtime:m5',
      defaultHostId: 'runtime:m5',
      collapsed: false,
      count: 0
    }
  ]

  const merged = mergeNoProjectRows({
    rows,
    homes: [makeFolderWorkspace()],
    label: 'No project',
    collapsedGroups: new Set(),
    hostOptions,
    defaultHostId: 'runtime:m5'
  })

  expect(
    merged.flatMap((row) =>
      row.type === 'host-header'
        ? [{ host: row.hostId, count: row.count, defaultOwner: row.defaultHostId }]
        : []
    )
  ).toEqual([
    { host: 'local', count: 1, defaultOwner: 'runtime:m5' },
    { host: 'runtime:m5', count: 0, defaultOwner: 'runtime:m5' }
  ])
})
