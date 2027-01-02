import React, { useMemo } from 'react'
import {
  closestCenter,
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type Modifier
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { appStoreActions } from '@/store/actions'
import { cn } from '@/lib/class-names'

const DRAG_START_DISTANCE_PX = 5
const POINTER_SENSOR_OPTIONS = { activationConstraint: { distance: DRAG_START_DISTANCE_PX } }

const keepInsideList: Modifier = ({ transform, draggingNodeRect, containerNodeRect }) => {
  if (!draggingNodeRect || !containerNodeRect) {
    return { ...transform, x: 0 }
  }
  const highestOffset = containerNodeRect.top - draggingNodeRect.top
  const lowestOffset = containerNodeRect.bottom - draggingNodeRect.bottom
  return { ...transform, x: 0, y: Math.min(Math.max(transform.y, highestOffset), lowestOffset) }
}
const LIST_MODIFIERS = [keepInsideList]

const nearestAgentToPointer: CollisionDetection = (args) => {
  const pointerY = args.pointerCoordinates?.y
  if (pointerY === undefined) {
    return closestCenter(args)
  }
  return args.droppableContainers
    .flatMap((droppableContainer) => {
      const rect = args.droppableRects.get(droppableContainer.id)
      if (!rect) {
        return []
      }
      const value = Math.max(rect.top - pointerY, pointerY - rect.bottom, 0)
      return [{ id: droppableContainer.id, data: { droppableContainer, value } }]
    })
    .toSorted((left, right) => left.data.value - right.data.value)
}

export type AgentDragHandleProps = Pick<
  React.HTMLAttributes<HTMLElement>,
  'onPointerDownCapture' | 'onDragStartCapture'
>

function cancelNativeDrag(event: React.DragEvent): void {
  event.preventDefault()
  event.stopPropagation()
}

export function SortableAgentRoots({
  paneKeys,
  renderAgent
}: {
  paneKeys: readonly string[]
  renderAgent: (paneKey: string, dragHandle: AgentDragHandleProps) => React.ReactNode
}): React.JSX.Element {
  const sensors = useSensors(useSensor(PointerSensor, POINTER_SENSOR_OPTIONS))
  const items = useMemo(() => [...paneKeys], [paneKeys])
  return (
    <DndContext
      sensors={sensors}
      accessibility={{ container: document.body }}
      collisionDetection={nearestAgentToPointer}
      modifiers={LIST_MODIFIERS}
      onDragEnd={({ active, over }) => {
        if (over && over.id !== active.id) {
          appStoreActions.setAgentOrder(
            arrayMove(items, items.indexOf(String(active.id)), items.indexOf(String(over.id)))
          )
        }
      }}
    >
      <SortableContext items={items} strategy={verticalListSortingStrategy}>
        {items.map((paneKey) => (
          <SortableAgentRoot key={paneKey} paneKey={paneKey} renderAgent={renderAgent} />
        ))}
      </SortableContext>
    </DndContext>
  )
}

function SortableAgentRoot({
  paneKey,
  renderAgent
}: {
  paneKey: string
  renderAgent: (paneKey: string, dragHandle: AgentDragHandleProps) => React.ReactNode
}): React.JSX.Element {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: paneKey })
  const dragHandle = useMemo<AgentDragHandleProps>(
    () => ({
      onPointerDownCapture: (event) => listeners?.onPointerDown?.(event),
      onDragStartCapture: cancelNativeDrag
    }),
    [listeners]
  )
  return (
    <div
      ref={setNodeRef}
      data-sortable-agent={paneKey}
      style={{
        transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined,
        transition
      }}
      className={cn(
        'min-w-0',
        isDragging && 'relative z-10 cursor-grabbing rounded-sm bg-worktree-sidebar'
      )}
    >
      {renderAgent(paneKey, dragHandle)}
    </div>
  )
}
