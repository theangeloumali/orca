import { vi } from 'vitest'
import { createTerminalServiceHealer, type TerminalServiceHealDeps } from './terminal-service-heal'

export const TEN_MINUTES_MS = 10 * 60_000
export const OLD_DAEMON = { pid: 4242, startedAtMs: 1_000 }

export function fakeDeps(
  overrides: Partial<Pick<TerminalServiceHealDeps, 'platform' | 'hasLocalDaemon'>> = {}
) {
  let nowMs = 50_000
  const deps = {
    platform: overrides.platform ?? 'darwin',
    now: () => nowMs,
    hasLocalDaemon: overrides.hasLocalDaemon ?? (() => true),
    readDaemonRecord: vi.fn<TerminalServiceHealDeps['readDaemonRecord']>(async () => OLD_DAEMON),
    isOlderThanBundleInstall: vi.fn<TerminalServiceHealDeps['isOlderThanBundleInstall']>(
      async () => true
    ),
    readTerminalHostStartedAtMs: vi.fn<TerminalServiceHealDeps['readTerminalHostStartedAtMs']>(
      async () => null
    ),
    restart: vi.fn<TerminalServiceHealDeps['restart']>(async () => ({
      status: 'restarted',
      killedCount: 3
    })),
    openResumeWindow: vi.fn<TerminalServiceHealDeps['openResumeWindow']>(),
    chatsWorking: vi.fn<TerminalServiceHealDeps['chatsWorking']>(async () => false),
    sleep: vi.fn<TerminalServiceHealDeps['sleep']>(() => new Promise<void>(() => {}))
  } satisfies TerminalServiceHealDeps
  const advance = (ms: number) => {
    nowMs += ms
  }
  return { deps, advance }
}

/** The startup heal opens the gate other heals wait behind; most tests start past it. */
export async function startedHealer(deps: TerminalServiceHealDeps) {
  const healer = createTerminalServiceHealer(deps)
  vi.mocked(deps.isOlderThanBundleInstall).mockResolvedValueOnce(false)
  await healer.healStaleTerminalServiceAfterStartup()
  return healer
}
