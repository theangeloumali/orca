import { MessageSquare, SquareTerminal } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'

function SessionCount({
  count,
  label,
  children
}: {
  count: number
  label: string
  children: React.ReactNode
}): React.JSX.Element | null {
  return count > 0 ? (
    <span role="img" aria-label={label} title={label} className="flex items-center gap-0.5">
      {children}
      {count}
    </span>
  ) : null
}

export function OpenSessionCounts({
  chats,
  terminals
}: {
  chats: number
  terminals: number
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <>
      <SessionCount
        count={chats}
        label={t('auto.components.sidebar.ProjectActivityMarks.openChats', '{{count}} open chats', {
          count: chats,
          defaultValue_one: '{{count}} open chat'
        })}
      >
        <MessageSquare className="size-3" aria-hidden />
      </SessionCount>
      <SessionCount
        count={terminals}
        label={t(
          'auto.components.sidebar.ProjectActivityMarks.openTerminals',
          '{{count}} open terminals',
          { count: terminals, defaultValue_one: '{{count}} open terminal' }
        )}
      >
        <SquareTerminal className="size-3" aria-hidden />
      </SessionCount>
    </>
  )
}
