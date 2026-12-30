import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '#shared/cli/cli-argument-boundary'

export const TERMINAL_HEAL_COMMAND_SPEC: CommandSpec = {
  path: ['terminal', 'heal'],
  summary: 'Restart a stale or folder-denied terminal service on a host',
  rootHelp: { section: 'Terminals', order: 2 },
  usage: 'orca terminal heal [--environment <name>] [--json]',
  allowedFlags: [...GLOBAL_FLAGS],
  notes: [
    "Restarts the host's terminal service and resumes the agents that were running in it.",
    'Use --environment <name> to heal a paired machine from here when its terminals stopped opening.'
  ],
  examples: ['orca terminal heal --environment "M1 MAX"', 'orca terminal heal --json']
}
