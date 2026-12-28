import { describe, expect, it } from 'vitest'
import { restartExitRespawnsPane, runHealRestart } from './heal-restart-in-flight'

describe('restartExitRespawnsPane', () => {
  it('is true for a restart exit only while a heal restart runs', async () => {
    expect(restartExitRespawnsPane(true)).toBe(false)
    await runHealRestart(async () => {
      expect(restartExitRespawnsPane(true)).toBe(true)
      expect(restartExitRespawnsPane(undefined)).toBe(false)
    })
    expect(restartExitRespawnsPane(true)).toBe(false)
  })

  it('clears once a failed heal restart rejects', async () => {
    await expect(
      runHealRestart(async () => {
        throw new Error('restart failed')
      })
    ).rejects.toThrow('restart failed')
    expect(restartExitRespawnsPane(true)).toBe(false)
  })
})
