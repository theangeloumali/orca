import { TerminalPaneRecentImages } from './TerminalRecentImages'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { PaneTitleOverlayRect } from './pane-title-overlay-rects'
import { ImeInput } from '@/lib/text-input/ime/ime-text-field'
import { useRef, type CSSProperties, type RefObject } from 'react'
import { PANE_DRAG_THRESHOLD_PX } from '@/lib/pane-manager/pane-layout/pane-drag-pointer'
import { focusPanePreservingOverlays } from '@/lib/pane-manager/pane-focus/pane-overlay-focus'
import type { ManagedPane } from '@/lib/pane-manager/pane-manager-types'
import type { PaneManager } from '@/lib/pane-manager/pane-manager'
import { useTranslate } from '@/i18n/use-translate'
import {
  canCloseTerminalPane,
  terminalPaneCloseLabel
} from '../layout/close/terminal-pane-close-affordance'
import { isImeCompositionKeyDown } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import type { PtyTransport } from '../pty-transport/pty-transport-types'
import { TerminalPaneHeaderDropSurface } from '../input/file-drop/TerminalPaneHeaderDropSurface'
import { makePaneKey } from '../../../../../shared/workspace-layout/stable-pane-id'
import { TerminalPaneHeaderActions } from './TerminalPaneHeaderActions'
import {
  isPaneHeaderButtonsTarget,
  type PaneHeaderSurface
} from '../../pane-header/PaneHeaderButtons'
import {
  hiddenPaneHeaderButtons,
  type HideablePaneHeaderButton
} from '#shared/workspace-layout/pane-header-buttons'
import { PaneHeaderTitle } from './PaneHeaderTitle'
import { usePaneHeaderTabSources } from './use-pane-header-title'
import {
  SESSION_RESTORED_BANNER_TEXT,
  SESSION_RESUME_UNAVAILABLE_BANNER_TEXT
} from '../session-restore/SessionRestoredBanner'
import type { SessionRestoredBannerPaneReasons } from '../session-restore/session-restored-banner-pane-state'

function restoredNotice(reasons: SessionRestoredBannerPaneReasons, paneId: number): string | null {
  const reason = reasons.get(paneId)
  if (!reason) {
    return null
  }
  return reason === 'resume-unavailable'
    ? SESSION_RESUME_UNAVAILABLE_BANNER_TEXT
    : SESSION_RESTORED_BANNER_TEXT
}

type TitlePress = { x: number; y: number; dragged: boolean; released: boolean }

/** The hideable buttons this pane can offer, and which UI it is showing. */
function terminalPaneHeaderButtons(pane: {
  isActivePane: boolean
  canShowTerminal?: boolean
  canHandOff?: boolean
  canResumeInChat?: boolean
  showSplitButton: boolean
}): { surface: PaneHeaderSurface; available: HideablePaneHeaderButton[] } {
  const available: HideablePaneHeaderButton[] = []
  if (pane.isActivePane && pane.canHandOff) {
    available.push('hand_off')
  }
  if (pane.isActivePane && pane.canResumeInChat && !pane.canShowTerminal) {
    available.push('resume_in_chat')
  }
  if (pane.showSplitButton) {
    available.push('split')
  }
  return { surface: pane.isActivePane && pane.canShowTerminal ? 'chat' : 'terminal', available }
}

type TerminalPaneHeaderOverlayProps = {
  tabId: string
  worktreeId: string
  cwd: string
  showAlwaysOnHeaders: boolean
  /** Used by ephemeral one-off command terminals that omit the header affordance. */
  showSplitButton?: boolean
  isTabPinned: boolean
  paneCount: number
  /** Reserved title row with derived title and actions, keeping controls clear of row-one TUI content. */
  hasPaneHeader: boolean
  activePaneId: number | null | undefined
  chatPaneHeader?: { paneId: number; surface: 'light' | 'dark'; titleBg?: string } | null
  panes: readonly ManagedPane[]
  paneTitles: Readonly<Record<number, string>>
  /** Pane headers cover the pane's restore banner, so they carry its notice instead. */
  sessionRestoredBannerPaneIds: SessionRestoredBannerPaneReasons
  paneTitleOverlayRects: Readonly<Record<number, PaneTitleOverlayRect>>
  renamingPaneId: number | null
  renameValue: string
  renameInputRef: RefObject<HTMLInputElement | null>
  titleUsesLightSurface: boolean
  paneTitleBackground: string
  terminalContentVisible: boolean
  hiddenStartupStyle: CSSProperties
  managerRef: RefObject<PaneManager | null>
  paneTransportsRef: RefObject<Map<number, PtyTransport>>
  /** True for native chat’s return-to-terminal control; entering chat uses the conversation action. */
  canShowTerminal?: boolean
  /** Flip the active pane from the native chat view back to the terminal. */
  onShowTerminal?: () => void
  /** Offers the tab menu's "Switch to Chat" for the active pane's own conversation. */
  canResumeInNewNativeChat?: boolean
  canContinueAgentSessionInNewSession?: boolean
  onContinueAgentSessionInNewSession?: (pane: ManagedPane) => void
  onSplitPane: (pane: ManagedPane, direction: 'vertical' | 'horizontal') => void
  onBeginPaneDrag: (paneId: number, handle: HTMLElement, event: PointerEvent) => void
  onActivatePaneTitleInteraction: (paneId: number) => void
  onPaneTitleContextMenu: (event: React.MouseEvent<HTMLElement>, paneId: number) => void
  onStartRename: (paneId: number, prefill?: string) => void
  onRemoveTitle: (paneId: number) => void
  onClosePane: (paneId: number) => void
  onRenameValueChange: (value: string) => void
  onRenameSubmit: () => void
  onRenameCancel: () => void
  onRenameBlur: () => void
}

export default function TerminalPaneHeaderOverlay({
  tabId,
  worktreeId,
  cwd,
  showAlwaysOnHeaders,
  showSplitButton = true,
  isTabPinned,
  paneCount,
  hasPaneHeader,
  activePaneId,
  chatPaneHeader = null,
  panes,
  paneTitles,
  sessionRestoredBannerPaneIds,
  paneTitleOverlayRects,
  renamingPaneId,
  renameValue,
  renameInputRef,
  titleUsesLightSurface,
  paneTitleBackground,
  terminalContentVisible,
  hiddenStartupStyle,
  managerRef,
  paneTransportsRef,
  canShowTerminal,
  onShowTerminal,
  canResumeInNewNativeChat,
  canContinueAgentSessionInNewSession,
  onContinueAgentSessionInNewSession,
  onSplitPane,
  onBeginPaneDrag,
  onActivatePaneTitleInteraction,
  onPaneTitleContextMenu,
  onStartRename,
  onRemoveTitle,
  onClosePane,
  onRenameValueChange,
  onRenameSubmit,
  onRenameCancel,
  onRenameBlur
}: TerminalPaneHeaderOverlayProps): React.JSX.Element {
  const t = useTranslate()
  const titlePressRef = useRef<TitlePress | null>(null)
  const recentImagesEnabled =
    useAppStoreKey('settings', (s) => s?.terminalDroppedImagesPreview) !== false
  const hiddenButtons = useAppStoreKey('settings', hiddenPaneHeaderButtons)
  const tabSources = usePaneHeaderTabSources(tabId, worktreeId)

  const renderPaneHeader = (
    pane: ManagedPane,
    chips: React.JSX.Element | null
  ): React.JSX.Element | null => {
    const title = paneTitles[pane.id]
    const isEditing = renamingPaneId === pane.id
    const overlayRect = paneTitleOverlayRects[pane.id]
    const isActivePane = activePaneId === pane.id
    const chatHeader = chatPaneHeader?.paneId === pane.id ? chatPaneHeader : null
    const isChromeless = showAlwaysOnHeaders && !title && !isEditing && !hasPaneHeader
    const showHeader =
      overlayRect && (showAlwaysOnHeaders || hasPaneHeader || Boolean(title) || isEditing)
    const closeLabel = terminalPaneCloseLabel(paneCount, t)
    // Titled split panes use X to clear titles; titled single panes still need a close control.
    const showCloseButton =
      showAlwaysOnHeaders &&
      (paneCount > 1 ? !title : canCloseTerminalPane({ paneCount, showSplitButton, isTabPinned }))
    if (!showHeader || !overlayRect) {
      return null
    }
    const { surface, available } = terminalPaneHeaderButtons({
      isActivePane,
      canShowTerminal,
      canHandOff: canContinueAgentSessionInNewSession,
      canResumeInChat: canResumeInNewNativeChat,
      showSplitButton
    })
    const shownButtons = available.filter((button) => !hiddenButtons.includes(button))
    const canDrag = paneCount > 1 || (hasPaneHeader && !isTabPinned)
    return (
      <TerminalPaneHeaderDropSurface
        destination={{ pane, tabId, worktreeId, cwd, managerRef, paneTransportsRef }}
        className="pane-title-bar"
        data-terminal-tab-id={tabId}
        data-pane-title-leaf-id={pane.leafId}
        data-pane-prevent-terminal-focus=""
        data-pane-title-surface={chatHeader?.surface}
        {...(isActivePane ? { 'data-active-pane': '' } : {})}
        {...(isChromeless ? { 'data-chromeless': '' } : {})}
        {...(isEditing ? { 'data-editing': '' } : {})}
        {...(hasPaneHeader ? { 'data-pane-header': '' } : {})}
        onPointerDownCapture={
          title || isEditing || hasPaneHeader
            ? (event) => {
                if (event.target instanceof Node && event.currentTarget.contains(event.target)) {
                  onActivatePaneTitleInteraction(pane.id)
                }
              }
            : undefined
        }
        onContextMenuCapture={(event) => {
          if (!isPaneHeaderButtonsTarget(event.target)) {
            onPaneTitleContextMenu(event, pane.id)
          }
        }}
        style={{
          left: overlayRect.left,
          top: overlayRect.top,
          width: overlayRect.width,
          ['--orca-pane-title-bg' as string]: chatHeader?.titleBg
        }}
      >
        {isEditing ? (
          <ImeInput
            ref={renameInputRef}
            className="pane-title-input"
            aria-label={t('auto.components.terminal.pane.TerminalPane.7dbbfcbecc', 'Pane title')}
            placeholder={t('auto.components.terminal.pane.TerminalPane.7dbbfcbecc', 'Pane title')}
            value={renameValue}
            onChange={(event) => onRenameValueChange(event.target.value)}
            onKeyDown={(event) => {
              // Wait for non-composition Enter so accepting a CJK IME candidate cannot commit the rename.
              if (isImeCompositionKeyDown(event)) {
                return
              }
              if (event.key === 'Tab') {
                // Commit Tab explicitly because headless/SSH focus may not blur; submitting closes the editor and makes later blur inert.
                onRenameSubmit()
              } else if (event.key === 'Enter' || event.key === 'Escape') {
                // Otherwise the Enter also reaches the terminal that takes the focus below.
                event.preventDefault()
                if (event.key === 'Enter') {
                  onRenameSubmit()
                } else {
                  onRenameCancel()
                }
                focusPanePreservingOverlays(pane)
              }
            }}
            onBlur={onRenameBlur}
          />
        ) : (
          <>
            <div className="pane-title-main flex min-w-0 flex-1 self-stretch">
              {hasPaneHeader ? (
                <PaneHeaderTitle
                  tabId={tabId}
                  leafId={pane.leafId}
                  paneId={pane.id}
                  isActivePane={isActivePane}
                  userTitle={title}
                  folderPath={cwd}
                  tabSources={tabSources}
                  notice={restoredNotice(sessionRestoredBannerPaneIds, pane.id)}
                  onBeginPaneDrag={canDrag ? onBeginPaneDrag : undefined}
                  onStartRename={onStartRename}
                />
              ) : title ? (
                <button
                  type="button"
                  className="pane-title-text"
                  onPointerDown={(event) => {
                    titlePressRef.current = {
                      x: event.clientX,
                      y: event.clientY,
                      dragged: false,
                      released: false
                    }
                    if (paneCount > 1) {
                      onBeginPaneDrag(pane.id, event.currentTarget, event.nativeEvent)
                    }
                  }}
                  onPointerMove={(event) => {
                    // Sticky: a drag that returns to its start point still ended a drag.
                    const press = titlePressRef.current
                    if (
                      press &&
                      Math.hypot(event.clientX - press.x, event.clientY - press.y) >=
                        PANE_DRAG_THRESHOLD_PX
                    ) {
                      press.dragged = true
                    }
                  }}
                  onPointerUp={() => {
                    if (titlePressRef.current) {
                      titlePressRef.current.released = true
                    }
                  }}
                  // A press the OS took away never gets its click, so it must not veto a later one.
                  onPointerCancel={() => {
                    titlePressRef.current = null
                  }}
                  // Capture is also released by the pointerup that ends a drag, before its click.
                  onLostPointerCapture={() => {
                    if (!titlePressRef.current?.released) {
                      titlePressRef.current = null
                    }
                  }}
                  onClick={() => {
                    // The click that ends a title drag must not also open rename.
                    const dragged = titlePressRef.current?.dragged === true
                    titlePressRef.current = null
                    if (!dragged) {
                      onStartRename(pane.id)
                    }
                  }}
                  aria-label={t(
                    'auto.components.terminal.pane.TerminalPane.cc5a2dc706',
                    'Edit pane title: {{value0}}',
                    { value0: title }
                  )}
                >
                  {title}
                </button>
              ) : null}
              {canDrag && !isChromeless && (
                <div
                  className="pane-title-drag-handle"
                  aria-hidden="true"
                  onPointerDown={(event) => {
                    onBeginPaneDrag(pane.id, event.currentTarget, event.nativeEvent)
                  }}
                />
              )}
              {showAlwaysOnHeaders && !(isActivePane && canShowTerminal) && chips}
            </div>
            {/* Actions belong to the active tab; visible inactive groups show titles only. */}
            {showAlwaysOnHeaders ? (
              <TerminalPaneHeaderActions
                pane={pane}
                tabId={tabId}
                worktreeId={worktreeId}
                isActivePane={isActivePane}
                surface={surface}
                available={available}
                shownButtons={shownButtons}
                title={title}
                splitSide={overlayRect.splitSide}
                showCloseButton={showCloseButton}
                closeLabel={closeLabel}
                canShowTerminal={canShowTerminal}
                onShowTerminal={onShowTerminal}
                onContinueAgentSessionInNewSession={onContinueAgentSessionInNewSession}
                onSplitPane={onSplitPane}
                onRemoveTitle={onRemoveTitle}
                onClosePane={onClosePane}
              />
            ) : null}
          </>
        )}
      </TerminalPaneHeaderDropSurface>
    )
  }

  return (
    <div
      className="pane-title-overlay-layer"
      data-pane-title-surface={titleUsesLightSurface ? 'light' : 'dark'}
      style={{
        display: terminalContentVisible ? undefined : 'none',
        ['--orca-pane-title-bg' as string]: paneTitleBackground,
        ...hiddenStartupStyle
      }}
    >
      {panes.map((pane) => (
        <TerminalPaneRecentImages
          key={makePaneKey(tabId, pane.leafId)}
          pane={pane}
          worktreeId={worktreeId}
          worktreePath={cwd}
          sourceTabId={tabId}
          enabled={recentImagesEnabled && terminalContentVisible}
          renderHeader={(chips) => renderPaneHeader(pane, chips)}
        />
      ))}
    </div>
  )
}
