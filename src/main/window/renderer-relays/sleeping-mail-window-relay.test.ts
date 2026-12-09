import { describe, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'

const requestRendererReply = vi.hoisted(() => vi.fn(async () => ({ requestId: 'r', woke: true })))

vi.mock('electron', () => ({ ipcMain: { on: vi.fn(), removeListener: vi.fn() } }))
vi.mock('./renderer-reply-request', () => ({ requestRendererReply }))

import { resumeSleepingAgentsInWindow } from './sleeping-mail-window-relay'

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the relay only passes the window through to the mocked reply request.
const window = {} as BrowserWindow
const PANE = 'tab-1:11111111-1111-4111-8111-111111111111'

describe('resumeSleepingAgentsInWindow', () => {
  it('forwards the wake reason with the pane request', async () => {
    const woke = await resumeSleepingAgentsInWindow(window, vi.fn(), 'wt-1', PANE, {
      reason: 'reboot'
    })

    expect(woke).toBe(true)
    expect(requestRendererReply).toHaveBeenCalledWith(
      window,
      expect.objectContaining({
        requestChannel: 'ui:resumeSleepingAgents',
        payload: expect.objectContaining({ worktreeId: 'wt-1', paneKey: PANE, reason: 'reboot' })
      })
    )
  })

  it('sends a whole-workspace resume without a reason', () => {
    const send = vi.fn()

    resumeSleepingAgentsInWindow(window, send, 'wt-1')

    expect(send).toHaveBeenCalledWith('ui:resumeSleepingAgents', { worktreeId: 'wt-1' })
  })
})
