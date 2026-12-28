import type {
  TerminalServiceHealResult,
  TerminalServiceHealSkipReason
} from '#shared/terminal/daemon/terminal-service-heal-result'
import type { CommandHandler } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'

const SKIPPED_REASON_TEXT: Record<TerminalServiceHealSkipReason, string> = {
  not_macos: 'only needed on macOS',
  not_stale: 'the terminal service could not be inspected',
  fresh_service_also_denied:
    'a fresh service would be denied too; grant Orca folder access in System Settings',
  rate_limited: 'it was restarted moments ago',
  in_flight: 'a restart is already running',
  no_service: 'no local terminal service on that machine',
  service_replaced: 'the terminal service that hit the problem was already replaced',
  chats_working: 'a chat was mid-reply; the heal retries once it is idle'
}

function formatTerminalHeal(result: TerminalServiceHealResult): string {
  if (result.status === 'healed') {
    const noun = result.restartedTerminals === 1 ? 'terminal' : 'terminals'
    return `Terminal service restarted (${result.restartedTerminals} ${noun} restarted).`
  }
  return `Terminal service not restarted: ${SKIPPED_REASON_TEXT[result.reason]}.`
}

export const terminalHealHandler: CommandHandler = async ({ client, json }) => {
  const result = await client.call('terminal.healService')
  printResult(result, json, formatTerminalHeal)
}
