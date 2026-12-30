import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readLibprocProcessFilePath } from '#shared/process-observation/darwin/libproc-addon'
import { readExecutablePath } from '#shared/terminal/pty/native-process/shell-process-readiness'
import { resolveProcessCwd } from './process-cwd'

vi.mock('#shared/process-observation/darwin/libproc-addon', () => ({
  readLibprocProcessFilePath: vi.fn()
}))
vi.mock('#shared/terminal/pty/native-process/shell-process-readiness', () => ({
  readExecutablePath: vi.fn()
}))

const PROJECT = '/projects/alpha'
const SPAWN_HELPER = '/app/node-pty/build/orca-napi-darwin-arm64/spawn-helper'
let nextUnusedPid = 50_000_000

function processReporting(reads: { cwd: string[]; executable: string | null }): number {
  const cwds = [...reads.cwd]
  vi.mocked(readLibprocProcessFilePath).mockImplementation(async () => cwds.shift() ?? null)
  vi.mocked(readExecutablePath).mockResolvedValue(reads.executable)
  nextUnusedPid += 1
  return nextUnusedPid
}

describe('resolveProcessCwd', () => {
  beforeEach(() => {
    vi.mocked(readLibprocProcessFilePath).mockReset()
    vi.mocked(readExecutablePath).mockReset()
  })

  it('does not report our own folder for a terminal whose shell has not started', async () => {
    const pid = processReporting({ cwd: [process.cwd(), process.cwd()], executable: SPAWN_HELPER })
    expect(await resolveProcessCwd(pid)).toBe('')
  })

  it('reads the folder again when the shell started right after the first read', async () => {
    const pid = processReporting({ cwd: [process.cwd(), PROJECT], executable: '/bin/zsh' })
    expect(await resolveProcessCwd(pid)).toBe(PROJECT)
  })

  it('reports our own folder for a shell that is really in it', async () => {
    const pid = processReporting({ cwd: [process.cwd(), process.cwd()], executable: '/bin/zsh' })
    expect(await resolveProcessCwd(pid)).toBe(process.cwd())
  })

  it('leaves the folder unknown when the running program cannot be read', async () => {
    const pid = processReporting({ cwd: [process.cwd(), process.cwd()], executable: null })
    expect(await resolveProcessCwd(pid)).toBe('')
  })

  it('does not look up the program for any other folder', async () => {
    const pid = processReporting({ cwd: [PROJECT], executable: SPAWN_HELPER })
    expect(await resolveProcessCwd(pid)).toBe(PROJECT)
    expect(readExecutablePath).not.toHaveBeenCalled()
  })
})
