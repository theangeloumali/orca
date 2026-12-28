import { defineMethod } from '../../core'
import { healTerminalService } from '../../../../daemon/heal/terminal-service-heal'

/** Lets a paired client restart this host's terminal service when its own folder access broke. */
export const TERMINAL_HEAL_METHODS = [
  defineMethod({
    name: 'terminal.healService',
    // It ends every terminal on the host, as terminalDaemon.restartSevered does.
    permission: 'host-admin',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: null,
    handler: async () => await healTerminalService('remote_request')
  })
]
