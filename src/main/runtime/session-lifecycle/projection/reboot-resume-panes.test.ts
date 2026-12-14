import { describe, expect, it } from 'vitest'
import type { SleepingAgentSessionRecord } from '../../../../shared/agent-session/lifecycle/agent-session-resume'
import { AGENT_STATUS_HYDRATE_MAX_AGE_MS } from '../../../../shared/agent-status/contracts/agent-status-freshness'
import { REBOOT_RESUME_PANE_CAP, rebootResumePanes } from './slept-workspace-wake'

const NOW = 1_800_000_000_000
// The boot that ended began an hour before these records were written.
const PREVIOUS_BOOT_START = NOW - 3_600_000
const LEAF = '11111111-1111-4111-8111-111111111111'
const key = (tabId: string): string => `${tabId}:${LEAF}`

function record(
  tabId: string,
  overrides: Partial<SleepingAgentSessionRecord> = {}
): SleepingAgentSessionRecord {
  return {
    paneKey: key(tabId),
    worktreeId: 'repo::/wt',
    agent: 'claude',
    providerSession: { key: 'session_id', id: `session-${tabId}` },
    prompt: 'refactor',
    state: 'done',
    capturedAt: NOW - 1_000,
    updatedAt: NOW - 1_000,
    origin: 'live',
    ...overrides
  }
}

function panesFor(
  records: SleepingAgentSessionRecord[],
  mainHolds: (paneKey: string) => boolean = () => false,
  startedAtMs = PREVIOUS_BOOT_START,
  endedAtMs = NOW
) {
  return rebootResumePanes(
    Object.fromEntries(records.map((entry) => [entry.paneKey, entry])),
    mainHolds,
    NOW,
    { startedAtMs, endedAtMs }
  )
}

describe('rebootResumePanes', () => {
  it('keeps live and quit records of resumable agents', () => {
    const panes = panesFor([record('a'), record('b', { origin: 'quit' })])
    expect(panes.map(({ paneKey }) => paneKey).sort()).toEqual([key('a'), key('b')])
    expect(panes[0]?.pane).toMatchObject({ worktreeId: 'repo::/wt', leafId: LEAF })
  })

  it('skips workspace-sleep, tab-open-only, prod-imported and originless records', () => {
    expect(
      panesFor([
        record('sleep', { origin: 'worktree-sleep', state: 'working' }),
        record('open-only', { restoreOnTabOpenOnly: true }),
        record('prod', { importedFromProd: true }),
        record('legacy', { origin: undefined })
      ])
    ).toEqual([])
  })

  it('skips records written before the boot that ended, and keeps the one written at its start', () => {
    const panes = panesFor([
      record('earlier-boot', { updatedAt: PREVIOUS_BOOT_START - 1 }),
      record('first-moment', { updatedAt: PREVIOUS_BOOT_START })
    ])
    expect(panes.map(({ paneKey }) => paneKey)).toEqual([key('first-moment')])
  })

  it('skips records older than the hydrate window and keeps the edge', () => {
    const panes = panesFor(
      [
        record('stale', { updatedAt: NOW - AGENT_STATUS_HYDRATE_MAX_AGE_MS - 1 }),
        record('edge', { updatedAt: NOW - AGENT_STATUS_HYDRATE_MAX_AGE_MS })
      ],
      () => false,
      0
    )
    expect(panes.map(({ paneKey }) => paneKey)).toEqual([key('edge')])
  })

  it('skips agents that cannot resume and sessions with no usable id', () => {
    const notResumable: SleepingAgentSessionRecord = Object.assign(record('x'), {
      agent: 'not-an-agent'
    })
    expect(
      panesFor([
        notResumable,
        record('empty', { providerSession: { key: 'session_id', id: '  ' } }),
        record('dash', { providerSession: { key: 'session_id', id: '--help' } })
      ])
    ).toEqual([])
  })

  it('skips SSH panes', () => {
    expect(panesFor([record('ssh', { connectionId: 'conn-1' })])).toEqual([])
    expect(panesFor([record('local', { connectionId: null })])).toHaveLength(1)
  })

  it('skips records whose pane key does not parse', () => {
    expect(panesFor([record('x', { paneKey: 'no-leaf' })])).toEqual([])
  })

  it('orders working panes first, then newest', () => {
    const panes = panesFor([
      record('old-done', { updatedAt: NOW - 5_000 }),
      record('new-done', { updatedAt: NOW - 1_000 }),
      record('old-working', { state: 'working', updatedAt: NOW - 9_000 }),
      record('new-working', { state: 'working', updatedAt: NOW - 2_000 })
    ])
    expect(panes.map(({ paneKey }) => paneKey)).toEqual([
      key('new-working'),
      key('old-working'),
      key('new-done'),
      key('old-done')
    ])
  })

  it('caps the list at 20, dropping the oldest idle panes first', () => {
    const idle = Array.from({ length: 25 }, (_, index) =>
      record(`idle-${index}`, { updatedAt: NOW - 100 - index })
    )
    const panes = panesFor([record('busy', { state: 'working', updatedAt: NOW - 90_000 }), ...idle])
    expect(REBOOT_RESUME_PANE_CAP).toBe(20)
    expect(panes).toHaveLength(20)
    expect(panes[0]?.paneKey).toBe(key('busy'))
    expect(panes.at(-1)?.paneKey).toBe(key('idle-18'))
  })

  it('tells which panes main holds', () => {
    const panes = panesFor([record('mine'), record('window')], (paneKey) => paneKey === key('mine'))
    expect(
      Object.fromEntries(panes.map(({ paneKey, heldByMain }) => [paneKey, heldByMain]))
    ).toEqual({
      [key('mine')]: true,
      [key('window')]: false
    })
  })

  it('asks mainHolds only about panes it returns', () => {
    const asked: string[] = []
    const idle = Array.from({ length: 25 }, (_, index) =>
      record(`idle-${index}`, { updatedAt: NOW - 100 - index })
    )
    panesFor(
      [
        record('ssh', { connectionId: 'conn-1' }),
        record('unparsable', { paneKey: 'no-leaf', state: 'working' }),
        record('earlier-boot', { updatedAt: PREVIOUS_BOOT_START - 1 }),
        ...idle
      ],
      (paneKey) => {
        asked.push(paneKey)
        return false
      }
    )
    expect(asked).toHaveLength(REBOOT_RESUME_PANE_CAP)
    expect(asked).not.toContain(key('ssh'))
    expect(asked).not.toContain(key('earlier-boot'))
    expect(asked).not.toContain(key('idle-24'))
  })

  it('does not spend a cap slot on a record whose pane key does not parse', () => {
    const idle = Array.from({ length: REBOOT_RESUME_PANE_CAP }, (_, index) =>
      record(`idle-${index}`, { updatedAt: NOW - 100 - index })
    )
    const panes = panesFor([
      record('unparsable', { paneKey: 'no-leaf', state: 'working' }),
      ...idle
    ])
    expect(panes).toHaveLength(REBOOT_RESUME_PANE_CAP)
  })

  it("skips a record the window's own resume rewrote", () => {
    const cutOff = record('cut', { updatedAt: NOW - 2_000 })
    const rewritten = record('rewritten', { updatedAt: NOW - 500 })
    expect(
      panesFor([cutOff, rewritten], () => false, PREVIOUS_BOOT_START, NOW - 1_000).map(
        ({ paneKey }) => paneKey
      )
    ).toEqual([key('cut')])
  })

  it('returns nothing without records', () => {
    expect(
      rebootResumePanes(undefined, () => false, NOW, {
        startedAtMs: PREVIOUS_BOOT_START,
        endedAtMs: NOW
      })
    ).toEqual([])
  })
})
