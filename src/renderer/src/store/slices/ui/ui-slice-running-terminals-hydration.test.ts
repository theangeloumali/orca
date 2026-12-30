import { describe, expect, it } from 'vitest'
import { getDefaultUIState } from '#shared/orca-profiles/constants'
import { createTestStore } from '../../testing/app-store-test-fixture'

describe('showOnlyRunningTerminals hydration', () => {
  it('restores a saved Active only toggle', () => {
    const store = createTestStore()
    store.getState().hydratePersistedUI({ ...getDefaultUIState(), showOnlyRunningTerminals: true })
    expect(store.getState().showOnlyRunningTerminals).toBe(true)
  })

  it('reads a profile without the field as off', () => {
    const store = createTestStore()
    const { showOnlyRunningTerminals: _omitted, ...legacy } = getDefaultUIState()
    store.getState().hydratePersistedUI(legacy)
    expect(store.getState().showOnlyRunningTerminals).toBe(false)
  })
})
