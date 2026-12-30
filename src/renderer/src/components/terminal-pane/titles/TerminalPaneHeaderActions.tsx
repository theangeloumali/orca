import { SquareTerminal, X } from 'lucide-react'
import { focusPanePreservingOverlays } from '@/lib/pane-manager/pane-focus/pane-overlay-focus'
import type { ManagedPane } from '@/lib/pane-manager/pane-manager-types'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { TerminalPaneResumeInChatButton } from '../chat/TerminalPaneResumeInChatButton'
import { makePaneKey } from '#shared/workspace-layout/stable-pane-id'
import type { HideablePaneHeaderButton } from '#shared/workspace-layout/pane-header-buttons'
import { NativeChatSettingsButton } from '../../native-chat/appearance/NativeChatSettingsButton'
import { PaneHandOffButton } from '../../pane-header/PaneHandOffButton'
import { PaneHeaderButtons, type PaneHeaderSurface } from '../../pane-header/PaneHeaderButtons'
import type { PaneTitleOverlayRect } from './pane-title-overlay-rects'
import { TerminalPaneSplitButton } from './TerminalPaneSplitButton'

type TerminalPaneHeaderActionsProps = {
  pane: ManagedPane
  tabId: string
  worktreeId: string
  isActivePane: boolean
  surface: PaneHeaderSurface
  available: HideablePaneHeaderButton[]
  shownButtons: HideablePaneHeaderButton[]
  title: string | undefined
  splitSide: PaneTitleOverlayRect['splitSide']
  showCloseButton: boolean
  closeLabel: string
  canShowTerminal?: boolean
  onShowTerminal?: () => void
  onContinueAgentSessionInNewSession?: (pane: ManagedPane) => void
  onSplitPane: (pane: ManagedPane, direction: 'vertical' | 'horizontal') => void
  onRemoveTitle: (paneId: number) => void
  onClosePane: (paneId: number) => void
}

/** Action buttons on a pane header; the active tab's panes own them. */
export function TerminalPaneHeaderActions({
  pane,
  tabId,
  worktreeId,
  isActivePane,
  surface,
  available,
  shownButtons,
  title,
  splitSide,
  showCloseButton,
  closeLabel,
  canShowTerminal,
  onShowTerminal,
  onContinueAgentSessionInNewSession,
  onSplitPane,
  onRemoveTitle,
  onClosePane
}: TerminalPaneHeaderActionsProps): React.JSX.Element {
  const t = useTranslate()
  return (
    <PaneHeaderButtons surface={surface} available={available}>
      {shownButtons.includes('hand_off') ? (
        <PaneHandOffButton
          surface={surface}
          onHandOff={() => onContinueAgentSessionInNewSession?.(pane)}
        />
      ) : null}
      {canShowTerminal && isActivePane ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="pane-title"
              size="icon-xs"
              aria-label={t('components.native-chat.toggle.showTerminal', 'Show terminal')}
              onClick={(event) => {
                event.stopPropagation()
                onShowTerminal?.()
              }}
            >
              <SquareTerminal className="size-3" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={4}>
            {t('components.native-chat.toggle.showTerminal', 'Show terminal')}
          </TooltipContent>
        </Tooltip>
      ) : shownButtons.includes('resume_in_chat') ? (
        <TerminalPaneResumeInChatButton
          tabId={tabId}
          worktreeId={worktreeId}
          paneKey={makePaneKey(tabId, pane.leafId)}
        />
      ) : null}
      {shownButtons.includes('split') ? (
        <TerminalPaneSplitButton
          isActivePane={isActivePane}
          side={splitSide}
          onSplit={(direction) => onSplitPane(pane, direction)}
        />
      ) : null}
      {title ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="pane-title-close"
              size="icon-xs"
              onClick={(event) => {
                event.stopPropagation()
                onRemoveTitle(pane.id)
                focusPanePreservingOverlays(pane)
              }}
              aria-label={t(
                'auto.components.terminal.pane.TerminalPane.f984ab2a30',
                'Remove pane title: {{value0}}',
                { value0: title }
              )}
            >
              <X className="size-3" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={4}>
            {t('auto.components.terminal.pane.TerminalPane.ac112e9036', 'Remove title')}
          </TooltipContent>
        </Tooltip>
      ) : null}
      {showCloseButton ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="pane-title-close"
              size="icon-xs"
              onClick={(event) => {
                event.stopPropagation()
                onClosePane(pane.id)
              }}
              aria-label={closeLabel}
            >
              <X className="size-3" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={4}>
            {closeLabel}
          </TooltipContent>
        </Tooltip>
      ) : null}
      {canShowTerminal && isActivePane ? <NativeChatSettingsButton /> : null}
    </PaneHeaderButtons>
  )
}
