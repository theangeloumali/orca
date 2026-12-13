import { defineMethod } from '../../core'
import { healTerminalService } from '../../../../daemon/heal/terminal-service-heal'

/** Lets a paired client restart this host's terminal service when its own folder access broke. */
export const TERMINAL_HEAL_METHODS = [
  defineMethod({
    name: 'terminal.healService',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async () => await healTerminalService('remote_request')
  })
]
