import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PersistedUIState } from '#shared/orca-profiles/persisted-ui-state-types'
import { getDefaultUIState } from '#shared/orca-profiles/constants'
import { createTestStore } from '../../testing/app-store-test-fixture'

// One persisted file shared by every window, like main's ui store.
function stubPersistedUI(): { current: PersistedUIState } {
  const persisted: { current: PersistedUIState } = { current: getDefaultUIState() }
  vi.stubGlobal('window', {
    api: {
      ui: {
        get: vi.fn(async () => persisted.current),
        set: vi.fn(async (update: Partial<PersistedUIState>) => {
          persisted.current = { ...persisted.current, ...update }
        })
      }
    }
  })
  return persisted
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

describe('dismissClientSuggestions persistence', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("keeps both windows' dismissals when each dismisses a different machine", async () => {
    const persisted = stubPersistedUI()
    const firstWindow = createTestStore()
    const secondWindow = createTestStore()

    firstWindow.getState().dismissClientSuggestions('local\u0000repo-a')
    await settle()
    secondWindow.getState().dismissClientSuggestions('ssh:box\u0000repo-b')
    await settle()

    expect(persisted.current.dismissedClientSuggestionsKey).toBe(
      'local\u0000repo-a\nssh:box\u0000repo-b'
    )
    expect(secondWindow.getState().dismissedClientSuggestionsKey).toBe(
      'local\u0000repo-a\nssh:box\u0000repo-b'
    )
  })

  it('shows the dismissal at once, before the persisted read returns', () => {
    stubPersistedUI()
    const store = createTestStore()
    store.getState().dismissClientSuggestions('local\u0000repo-a')
    expect(store.getState().dismissedClientSuggestionsKey).toBe('local\u0000repo-a')
  })
})

describe('dismissIdleProjects', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps earlier idle dismissals in this window, as the saved profile does', () => {
    const persisted = stubPersistedUI()
    const store = createTestStore()
    store.getState().dismissIdleProjects('local\u0000repo-a\nlocal\u0000repo-b')
    store.getState().dismissIdleProjects('local\u0000repo-c')
    const expected = 'local\u0000repo-a\nlocal\u0000repo-b\nlocal\u0000repo-c'
    expect(store.getState().dismissedIdleProjectsKey).toBe(expected)
    expect(persisted.current.dismissedIdleProjectsKey).toBe(expected)
  })
})
