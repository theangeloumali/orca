import { expect, it } from 'vitest'
import { sendNewHostUiKeysApart, type UIUpdates } from './web-new-host-ui-keys'

function writesFor(updates: UIUpdates): UIUpdates[] {
  const writes: UIUpdates[] = []
  void sendNewHostUiKeysApart(updates, async (write) => {
    writes.push(write)
  })
  return writes
}

it('keeps filter changes savable on an older host that rejects an agent order', () => {
  expect(
    writesFor({ showOnlyRunningTerminals: true, agentRankByPaneKey: { 'pane-1': 1 } })
  ).toEqual([{ showOnlyRunningTerminals: true }, { agentRankByPaneKey: { 'pane-1': 1 } }])
})

it('sends each newer key in its own write', () => {
  expect(
    writesFor({ sidebarThreadsSizedWithoutProjects: true, agentRankByPaneKey: { 'pane-1': 1 } })
  ).toEqual([{ sidebarThreadsSizedWithoutProjects: true }, { agentRankByPaneKey: { 'pane-1': 1 } }])
})

it('sends an ordinary write whole', () => {
  expect(writesFor({ showOnlyRunningTerminals: false })).toEqual([
    { showOnlyRunningTerminals: false }
  ])
})
