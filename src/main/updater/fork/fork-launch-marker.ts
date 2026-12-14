import { OFFICIAL_UPDATES_DISABLED } from '../fork-build-updates'
import { loadUpdaterService } from '../updater-service-slot'

function markForkBuildLaunched(): void {
  void loadUpdaterService()
    .then((service) => service.markForkBuildLaunched())
    .catch((error: unknown) => console.warn('[fork-updater] could not record the launch:', error))
}

/** A swapped-in fork build is kept only once its main window has loaded, not when main starts. */
export function markForkLaunchedOnWindowLoad(
  contents: { once(event: 'did-finish-load', listener: () => void): unknown },
  isForkBuild = OFFICIAL_UPDATES_DISABLED,
  markLaunched = markForkBuildLaunched
): void {
  if (isForkBuild) {
    contents.once('did-finish-load', markLaunched)
  }
}
