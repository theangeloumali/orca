import { describe, expect, it } from 'vitest'
import { getDefaultUIState } from '#shared/orca-profiles/constants'
import { createTestStore } from '../../testing/app-store-test-fixture'

describe('showOnlyNeedsYou hydration', () => {
  it('restores a saved Needs you chip', () => {
    const store = createTestStore()
    store.getState().hydratePersistedUI({ ...getDefaultUIState(), showOnlyNeedsYou: true })
    expect(store.getState().showOnlyNeedsYou).toBe(true)
  })

  it('reads a profile without the field as off', () => {
    const store = createTestStore()
    const { showOnlyNeedsYou: _omitted, ...legacy } = getDefaultUIState()
    store.getState().hydratePersistedUI(legacy)
    expect(store.getState().showOnlyNeedsYou).toBe(false)
  })
})

describe('sidebar find query', () => {
  it('starts empty and is never written to the profile', () => {
    const store = createTestStore()
    expect(store.getState().sidebarFindQuery).toBe('')
    store.getState().setSidebarFindQuery('api')
    expect(store.getState().sidebarFindQuery).toBe('api')
    expect('sidebarFindQuery' in getDefaultUIState()).toBe(false)
  })
})
