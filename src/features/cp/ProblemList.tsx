import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type Modifier,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { Pencil, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import type { CpList } from '../../data/cp/cpApi.ts'
import { itemsOf, MAX_LIST_TITLE, titleOf, useCp } from '../../data/cp/cpStore.ts'
import { problemKey } from '../../data/cp/problems.ts'
import { plural } from '../../lib/format.ts'
import { Button } from '../../ui/Button.tsx'
import { ProgressRing } from '../../ui/ProgressRing.tsx'
import { RollingNumber } from '../../ui/RollingNumber.tsx'
import { AddProblem } from './AddProblem.tsx'
import styles from './ProblemList.module.css'
import { ProblemRow } from './ProblemRow.tsx'

/** Rows move up and down only, and stay inside their own list. */
const withinList: Modifier = ({ transform, draggingNodeRect, containerNodeRect }) => {
  if (!draggingNodeRect || !containerNodeRect) return { ...transform, x: 0 }
  const top = containerNodeRect.top - draggingNodeRect.top
  const bottom = containerNodeRect.bottom - draggingNodeRect.bottom
  return { ...transform, x: 0, y: Math.min(Math.max(transform.y, top), bottom) }
}

const screenReaderInstructions = {
  draggable:
    'To pick up a problem, press space or enter. Use the arrow keys to move it, then space or enter to drop it, or escape to cancel.',
}

export function ProblemList({ list }: { list: CpList }) {
  const allItems = useCp((state) => state.items)
  const solves = useCp((state) => state.solves)
  const problems = useCp((state) => state.problems)
  const moveItems = useCp((state) => state.moveItems)
  const items = useMemo(() => itemsOf(allItems, list.id), [allItems, list.id])
  const ids = useMemo(() => items.map((item) => item.id), [items])
  const solved = items.filter((item) => solves[problemKey(item)]).length

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 3 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const announcements = useMemo<Announcements>(() => {
    const name = (id: UniqueIdentifier | undefined) => {
      const item = items.find((candidate) => candidate.id === id)
      return item ? titleOf({ problems }, item) : 'the problem'
    }
    return {
      onDragStart: ({ active }) => `Picked up ${name(active.id)}.`,
      onDragOver: ({ active, over }) =>
        over
          ? `${name(active.id)} is over ${name(over.id)}.`
          : `${name(active.id)} is not over a problem.`,
      onDragEnd: ({ active, over }) =>
        over
          ? `${name(active.id)} moved to where ${name(over.id)} was.`
          : `${name(active.id)} was dropped.`,
      onDragCancel: ({ active }) => `Moving ${name(active.id)} was cancelled.`,
    }
  }, [items, problems])

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    moveItems(list.id, arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))))
  }

  return (
    <section className={styles.list} aria-label={list.title}>
      <ListHeader list={list} solved={solved} total={items.length} />
      {items.length === 0 ? (
        <p className={styles.empty}>No problems yet. Paste a link below to add one.</p>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[withinList]}
          accessibility={{ announcements, screenReaderInstructions }}
          onDragEnd={onDragEnd}
        >
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ul className={styles.rows} aria-label={`Problems in ${list.title}`}>
              {items.map((item) => (
                <ProblemRow key={item.id} item={item} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
      <AddProblem listId={list.id} listTitle={list.title} />
    </section>
  )
}

function ListHeader({ list, solved, total }: { list: CpList; solved: number; total: number }) {
  const renameList = useCp((state) => state.renameList)
  const deleteList = useCp((state) => state.deleteList)
  const [renaming, setRenaming] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [title, setTitle] = useState(list.title)
  // Set by Escape, so the blur as the field closes doesn't save what was typed.
  const cancelled = useRef(false)

  function finishRename(save: boolean) {
    if (!renaming) return
    if (save && !cancelled.current) renameList(list.id, title)
    cancelled.current = !save
    setRenaming(false)
  }

  return (
    <header className={styles.header}>
      {renaming ? (
        <form
          className={styles.rename}
          onSubmit={(event) => {
            event.preventDefault()
            finishRename(true)
          }}
        >
          <input
            className={styles.renameInput}
            value={title}
            maxLength={MAX_LIST_TITLE}
            aria-label="List name"
            ref={(input) => input?.focus()}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') finishRename(false)
            }}
            onBlur={() => finishRename(true)}
          />
        </form>
      ) : (
        <h2 className={styles.title}>{list.title}</h2>
      )}

      <ProgressRing
        value={total ? solved / total : 0}
        size={16}
        stroke={2}
        label={`${solved} of ${plural(total, 'problem')} solved`}
      />
      <span className={styles.count} aria-hidden="true">
        <RollingNumber value={solved} />/{total}
      </span>

      {confirming ? (
        <span className={styles.confirm}>
          <span>
            Delete this list
            {total > 0 && ` and its ${plural(total, 'problem')}`}?
          </span>
          <Button size="sm" variant="danger" onClick={() => deleteList(list.id)}>
            Delete
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </span>
      ) : (
        <span className={styles.tools}>
          <button
            type="button"
            className={styles.tool}
            aria-label={`Rename “${list.title}”`}
            onClick={() => {
              cancelled.current = false
              setTitle(list.title)
              setRenaming(true)
            }}
          >
            <Pencil size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.tool}
            aria-label={`Delete “${list.title}”`}
            onClick={() => setConfirming(true)}
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </span>
      )}
    </header>
  )
}
