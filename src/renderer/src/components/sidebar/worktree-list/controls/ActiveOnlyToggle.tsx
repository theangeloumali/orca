import { Activity } from 'lucide-react'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export function ActiveOnlyToggle() {
  const t = useTranslate()
  const active = useAppStoreKey('showOnlyRunningTerminals')
  const setActive = appStoreActions.setShowOnlyRunningTerminals
  const tooltip = active
    ? t('auto.components.sidebar.activeOnly.tooltipOn', 'Show all workspaces')
    : t(
        'auto.components.sidebar.activeOnly.tooltipOff',
        'Show only workspaces with an open chat or terminal'
      )
  return (
    // Positioned so it paints above the header's full-width fold button.
    <span className="relative flex shrink-0" data-sidebar-header-actions="">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            // Filled while on, so a narrowed list is never mistaken for the whole one.
            variant={active ? 'secondary' : 'muted-field-icon'}
            size="icon-xs"
            aria-label={t('auto.components.sidebar.activeOnly.label', 'Active only')}
            aria-pressed={active}
            onClick={() => setActive(!active)}
          >
            <Activity className="size-3" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6}>
          {tooltip}
        </TooltipContent>
      </Tooltip>
    </span>
  )
}
