import { describe, expect, it } from 'vitest'
import { getOwnLivePtyIdsByTabId } from './visible-worktree-activity-inputs'
import { personWorkspaceKey } from '#shared/workspace/identity/person-workspace-key'

describe('getOwnLivePtyIdsByTabId', () => {
  it('keeps the live terminals of own tabs, with their id lists unchanged', () => {
    const live = ['pty-1', 'pty-2']
    const result = getOwnLivePtyIdsByTabId(
      { own: [{ id: 'live' }, { id: 'exited' }, { id: 'never-started' }] },
      { live, exited: [], orphaned: ['pty-3'] }
    )
    expect(result).toEqual({ live })
    expect(result.live).toBe(live)
  })

  it('leaves out the tabs of a teammate workspace this window only shows', () => {
    const teammate = personWorkspaceKey({ folderWorkspaceId: 'f', botId: 'b', accountId: 'a' })
    expect(
      getOwnLivePtyIdsByTabId(
        { own: [{ id: 'mine' }], [teammate]: [{ id: 'theirs' }] },
        { mine: ['pty-1'], theirs: ['pty-2'] }
      )
    ).toEqual({ mine: ['pty-1'] })
  })
})
