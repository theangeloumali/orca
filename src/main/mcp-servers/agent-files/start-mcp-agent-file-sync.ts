import { IS_ORCA_DEV_APP } from '../../../shared/fork/orca-dev-app-flag'
import { startMcpAgentFileSync as startHostListSync } from './mcp-agent-file-sync'

// The agents' files under the home folder are prod's; Orca Dev's list stays in its own userData.
export const startMcpAgentFileSync = IS_ORCA_DEV_APP ? () => () => {} : startHostListSync
