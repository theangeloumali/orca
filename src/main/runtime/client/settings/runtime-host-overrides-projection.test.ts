import { describe, expect, it } from 'vitest'
import { projectRuntimeHostOverrides } from './runtime-host-overrides-projection'

describe('projectRuntimeHostOverrides', () => {
  it('shares labels, colors and tints but keeps the echo preference private', () => {
    expect(
      projectRuntimeHostOverrides({
        'ssh:m1': {
          displayLabel: ' M1 Max ',
          color: '#3b82f6',
          sectionTint: 'strong',
          terminalRemotePredictiveEcho: 'always'
        }
      })
    ).toEqual({ 'ssh:m1': { displayLabel: 'M1 Max', color: '#3b82f6', sectionTint: 'strong' } })
  })

  it('keeps a host that has only a color, and drops one with only private keys', () => {
    expect(
      projectRuntimeHostOverrides({
        local: { color: 'none' },
        'ssh:nas': { terminalRemotePredictiveEcho: 'off' }
      })
    ).toEqual({ local: { color: 'none' } })
  })

  it('drops an unknown tint and handles no overrides', () => {
    // Stored settings can hold a tint this build no longer knows.
    const unknownTint: Parameters<typeof projectRuntimeHostOverrides>[0] = JSON.parse(
      '{"local":{"sectionTint":"loud"}}'
    )
    expect(projectRuntimeHostOverrides(unknownTint)).toEqual({})
    expect(projectRuntimeHostOverrides(undefined)).toEqual({})
  })
})
