import { describe, expect, it } from 'vitest'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { getDefaultSettings } from '../../../../../shared/orca-profiles/constants'
import { mergeRuntimeSettings } from './web-preference-normalization'

const mergeIntoLocal = (runtime: Partial<GlobalSettings>): GlobalSettings =>
  mergeRuntimeSettings(local, runtime)

const local: GlobalSettings = {
  ...getDefaultSettings('~'),
  hostSettingOverrides: {
    'ssh:box': { displayLabel: 'Old name', color: '#ef4444', sectionTint: 'strong' },
    local: { color: 'none' }
  }
}

describe('paired web settings merge', () => {
  it('takes device names from the host but keeps this browser’s colors and backgrounds', () => {
    const merged = mergeIntoLocal({
      hostSettingOverrides: { 'ssh:box': { displayLabel: 'Box' } }
    })
    expect(merged.hostSettingOverrides).toEqual({
      'ssh:box': { displayLabel: 'Box', color: '#ef4444', sectionTint: 'strong' },
      local: { color: 'none' }
    })
  })

  it('drops a name the host cleared without dropping the color', () => {
    const merged = mergeIntoLocal({ hostSettingOverrides: {} })
    expect(merged.hostSettingOverrides).toEqual({
      'ssh:box': { color: '#ef4444', sectionTint: 'strong' },
      local: { color: 'none' }
    })
  })

  it('keeps this browser’s group backgrounds when the host sends its own', () => {
    const browser: GlobalSettings = { ...local, projectGroupTints: { clients: 'strong' } }
    const merged = mergeRuntimeSettings(browser, {
      projectGroupTints: { clients: 'off', oss: 'subtle' }
    })
    expect(merged.projectGroupTints).toEqual({ clients: 'strong' })
  })

  it('leaves local overrides alone when the host sends none', () => {
    expect(mergeIntoLocal({}).hostSettingOverrides).toEqual(local.hostSettingOverrides)
  })
})
