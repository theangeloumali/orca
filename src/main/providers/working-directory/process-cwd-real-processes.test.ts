import { spawn, type ChildProcess } from 'node:child_process'
import { copyFileSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resolveProcessCwd } from './process-cwd'

let folder: string
let waiting: ChildProcess | undefined

function startWaiting(program: string, cwd: string): number {
  waiting = spawn(program, ['30'], { cwd, stdio: 'ignore' })
  return waiting.pid!
}

describe.runIf(process.platform === 'darwin')('resolveProcessCwd with real processes', () => {
  beforeEach(() => {
    folder = realpathSync(mkdtempSync(join(tmpdir(), 'orca-process-cwd-')))
  })

  afterEach(() => {
    waiting?.kill('SIGKILL')
    rmSync(folder, { recursive: true, force: true })
  })

  it('does not report our own folder while a terminal is still in its spawn helper', async () => {
    const spawnHelper = join(folder, 'spawn-helper')
    copyFileSync('/bin/sleep', spawnHelper)
    expect(await resolveProcessCwd(startWaiting(spawnHelper, process.cwd()))).toBe('')
  })

  it('reports our own folder for another program that runs in it', async () => {
    const pid = startWaiting('/bin/sleep', process.cwd())
    expect(await resolveProcessCwd(pid)).toBe(process.cwd())
  })

  it('reports the folder of a program that runs elsewhere', async () => {
    expect(await resolveProcessCwd(startWaiting('/bin/sleep', folder))).toBe(folder)
  })
})
