import {
  buildConfiguredProxyEnv,
  buildLaunchProxyEnv
} from '../../../../shared/network/network-proxy'
import type { PtySpawnOperationState, PtySpawnExecutionFacts } from './spawn-operation-state'
import {
  captureSavedResumeCleanup,
  chooseSavedResumeFreshLaunch,
  resumeSpawnRefusal,
  type ResumeSpawnAdmission,
  type ResumeSpawnRefusal
} from '../../../pty/host-env/saved-resume-admission'
import { followMovedClaudeResume } from '../../../pty/host-env/claude-saved-resume'
import { IS_ORCA_DEV_APP } from '#shared/fork/orca-dev-app-flag'
import {
  isClaudeSessionLiveOnThisMac,
  type ConfiguredClaudeHomes
} from '../../../startup/dev-app/orca-dev-claude-liveness'
import { forkProdOriginResume } from '../../../startup/dev-app/orca-dev-resume-fork'

/** Capture the acquired pane's source once; only the physical-fresh branch judges its launch. */
export async function prepareSavedPtyResume(
  ctx: PtySpawnOperationState,
  facts: PtySpawnExecutionFacts
) {
  const args = ctx.args
  args.launchConfig = facts.launchConfig
  const captured: ResumeSpawnAdmission | null =
    args.resumeOrigin === 'saved' && args.launchAgent && args.resumeProviderSession
      ? {
          verdict: 'admitted',
          refused: { agent: args.launchAgent, providerSession: args.resumeProviderSession }
        }
      : null
  await captureSavedResumeCleanup(
    ctx.deps.runtime?.parts.agents,
    ctx.deps.runtime?.parts.resume,
    ctx.deps.store,
    facts.savedResumePaneKey ?? null,
    captured,
    args.worktreeId
  )
  return async (inherited?: ResumeSpawnRefusal): Promise<void> => {
    ctx.spawnOptions.env = { ...ctx.spawnOptions.env }
    // An ensured claim names the saved session, so its launch may not become another one's.
    const moved =
      inherited || args.agentSessionEnsure
        ? null
        : await followMovedClaudeResume(
            ctx.deps.runtime,
            ctx.deps.runtime?.parts.resume.agentSessionResumeClaims,
            args,
            ctx.expectedWslDistro,
            ctx.spawnOptions,
            facts.savedResumePaneKey ?? null
          )
    if (moved) {
      ctx.movedResumeClaim = moved.claim
    }
    ctx.resumeAdmission =
      inherited ??
      moved?.admission ??
      (await chooseSavedResumeFreshLaunch(
        ctx.deps.runtime,
        args,
        ctx.expectedWslDistro,
        ctx.spawnOptions,
        // A restart is the user's own resume, even of a conversation open twice.
        args.replacesPtyId === undefined ? (facts.savedResumePaneKey ?? null) : null
      ))
    if (captured && ctx.resumeAdmission) {
      ctx.resumeAdmission = {
        ...ctx.resumeAdmission,
        refused: captured.refused,
        sourceRecord: captured.sourceRecord
      }
    }
    await forkOrcaDevProdOriginResume(ctx, captured?.sourceRecord?.importedFromProd === true)
    if (resumeSpawnRefusal(ctx.resumeAdmission)) {
      // The daemon's host env already mirrors agent proxy overrides into both spellings.
      if (ctx.isDaemonHostSpawn) {
        const overrides = buildLaunchProxyEnv(undefined, facts.launchConfig?.agentEnv)
        const defaults = buildConfiguredProxyEnv(ctx.deps.getSettings?.())
        const env = ctx.spawnOptions.env
        for (const [key, value] of Object.entries(overrides)) {
          if (env[key] === value) {
            delete env[key]
          }
          if (defaults[key] !== undefined) {
            env[key] ??= defaults[key]
          }
        }
      }
      ctx.validateCodexResumeDispatch = undefined
      facts.suppressRefusedLaunch?.()
    }
  }
}

type OrcaDevResumeForkState = Pick<
  PtySpawnOperationState,
  'args' | 'spawnOptions' | 'expectedWslDistro' | 'resumeAdmission'
> & { deps?: { store?: { getSettings(): ConfiguredClaudeHomes['settings'] } } }

/** Orca Dev resumes a conversation prod owns as a fork, never as a second writer. */
export async function forkOrcaDevProdOriginResume(
  state: OrcaDevResumeForkState,
  importedFromProd: boolean
): Promise<void> {
  if (IS_ORCA_DEV_APP && state.expectedWslDistro === null) {
    state.resumeAdmission = await forkProdOriginResume(
      state.args,
      state.spawnOptions,
      state.resumeAdmission,
      {
        importedFromProd,
        // Custom Claude homes come from settings, so a user-typed resume sees them too.
        isSessionLive: (sessionId) =>
          isClaudeSessionLiveOnThisMac(sessionId, state.deps?.store?.getSettings())
      }
    )
  }
}
