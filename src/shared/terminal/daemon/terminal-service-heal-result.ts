export type TerminalServiceHealSkipReason =
  | 'not_macos'
  | 'not_stale'
  | 'fresh_service_also_denied'
  | 'rate_limited'
  | 'in_flight'
  | 'no_service'
  | 'service_replaced'
  | 'chats_working'

export type TerminalServiceHealResult =
  | { status: 'healed'; restartedTerminals: number }
  | { status: 'skipped'; reason: TerminalServiceHealSkipReason }
