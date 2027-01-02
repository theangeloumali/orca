// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { shouldIgnoreWorkspaceKanbanCardPointerDown } from './workspace-kanban-card-pointer-drag-start'

it('leaves a press on a sortable agent to the agent, so its drag cannot move the card', () => {
  const card = document.createElement('div')
  card.innerHTML =
    '<h3>Workspace</h3><div data-sortable-agent="pane-1"><span>Agent name</span></div>'
  const agentName = card.querySelector('span')
  const cardTitle = card.querySelector('h3')
  expect(shouldIgnoreWorkspaceKanbanCardPointerDown(agentName, card)).toBe(true)
  expect(shouldIgnoreWorkspaceKanbanCardPointerDown(cardTitle, card)).toBe(false)
})
