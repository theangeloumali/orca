import { describe, expect, it } from 'vitest'
import type { SleepingAgentSessionRecord } from '../../../../shared/agent-session/lifecycle/agent-session-resume'
import { getDefaultWorkspaceSession } from '../../../../shared/orca-profiles/constants'
import type { WorkspaceSessionState } from '../../../../shared/workspace-session/workspace-session-state-types'
import { markResumedRecordLive } from './sleep-record-pane-claim'
import { rebootResumePanes } from './slept-workspace-wake'

const PANE = 'tab-1:11111111-1111-4111-8111-111111111111'
const RESUMED_AT = 5_000_000
const NEXT_BOOT_START = 4_000_000

function record(overrides: Partial<SleepingAgentSessionRecord> = {}): SleepingAgentSessionRecord {
  return {
    paneKey: PANE,
    worktreeId: 'repo::/wt',
    agent: 'claude',
    providerSession: { key: 'session_id', id: 'session-1' },
    prompt: 'refactor',
    state: 'done',
    capturedAt: 1_000,
    updatedAt: 1_000,
    origin: 'live',
    ...overrides
  }
}

/** Runs the mark against a one-record session and returns what it stored. */
async function markedRecord(
  stored: SleepingAgentSessionRecord,
  resumed: SleepingAgentSessionRecord
): Promise<SleepingAgentSessionRecord | undefined> {
  let session: WorkspaceSessionState = {
    ...getDefaultWorkspaceSession(),
    sleepingAgentSessionsByPaneKey: { [PANE]: stored }
  }
  await markResumedRecordLive(
    async (edit) => {
      session = edit(session) ?? session
    },
    PANE,
    resumed,
    RESUMED_AT
  )
  return session.sleepingAgentSessionsByPaneKey?.[PANE]
}

describe('markResumedRecordLive', () => {
  it('stamps a saved record so the next reboot counts it in the boot it ran through', async () => {
    const saved = record()
    const marked = await markedRecord(saved, saved)
    expect(marked).toMatchObject({ origin: 'live', updatedAt: RESUMED_AT })
    expect(
      rebootResumePanes({ [PANE]: marked! }, () => false, RESUMED_AT + 1_000, {
        startedAtMs: NEXT_BOOT_START,
        endedAtMs: RESUMED_AT + 1_000
      })
    ).toHaveLength(1)
  })

  it('keeps a quit record quit but live in the boot', async () => {
    const saved = record({ origin: 'quit' })
    expect(await markedRecord(saved, saved)).toMatchObject({
      origin: 'quit',
      updatedAt: RESUMED_AT
    })
  })

  it('marks a slept record live', async () => {
    const slept = record({ origin: 'worktree-sleep', state: 'working' })
    expect(await markedRecord(slept, slept)).toMatchObject({
      origin: 'live',
      updatedAt: RESUMED_AT
    })
  })

  it('leaves a newer capture of the pane alone', async () => {
    const resumed = record()
    const newer = record({ capturedAt: 2_000, updatedAt: 2_000 })
    expect(await markedRecord(newer, resumed)).toEqual(newer)
  })
})
