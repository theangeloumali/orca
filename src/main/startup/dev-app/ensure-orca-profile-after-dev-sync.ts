import { ensureActiveOrcaProfile } from '../../orca-profiles/profile-index-store'
import { IS_ORCA_DEV_APP } from './orca-dev-app'
import { syncOrcaDevProfileAtStartup } from './orca-dev-profile-sync-worker'

/** Orca Dev pulls Orca's profile before the store loads, so each launch opens on Orca's latest state. */
export async function ensureActiveOrcaProfileAfterDevSync(): Promise<
  ReturnType<typeof ensureActiveOrcaProfile>
> {
  if (IS_ORCA_DEV_APP) {
    await syncOrcaDevProfileAtStartup()
  }
  return ensureActiveOrcaProfile()
}
