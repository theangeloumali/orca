import { ORCA_FORK_DEV_APP_ENV } from '#shared/fork/orca-dev-app-flag'
import { deleteEnvKeys } from '#shared/runtime/install-sibling-require'

export function stripInheritedBuildModeEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  // Orca inherits its own build mode; leaking it changes user next/Vitest behavior. Explicit spawn env and rc files still win.
  const next = { ...env }
  deleteEnvKeys(next, ['NODE_ENV', ORCA_FORK_DEV_APP_ENV])
  return next
}
