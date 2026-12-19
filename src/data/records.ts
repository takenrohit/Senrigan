import {
  collectionNames,
  type Change,
  type CollectionName,
  type Collections,
  type Records,
} from './types.ts'

export function emptyRecords(): Records {
  return { sources: {}, goals: {}, tasks: {}, tracks: {}, timeEntries: {}, dayNotes: {} }
}

export function byId<T extends { id: string }>(items: T[]): Record<string, T> {
  return Object.fromEntries(items.map((item) => [item.id, item]))
}

function applyTo<K extends CollectionName>(
  records: Records,
  name: K,
  change: Change,
): Record<string, Collections[K]> {
  const current: Record<string, Collections[K]> = records[name]
  const removed = change.delete?.[name] ?? []
  const added = change.put?.[name] ?? []
  if (removed.length === 0 && added.length === 0) return current

  const next = { ...current }
  for (const id of removed) delete next[id]
  for (const item of added) next[item.id] = item
  return next
}

/** Returns new records with the change applied. Untouched collections keep their identity. */
export function applyChange(records: Records, change: Change): Records {
  const next = { ...records }
  for (const name of collectionNames) {
    Object.assign(next, { [name]: applyTo(records, name, change) })
  }
  return next
}

function undoFor<K extends CollectionName>(
  name: K,
  change: Change,
  current: Records,
  before: Records,
  after: Records,
  undo: Required<Change>,
): void {
  const touched = [
    ...(change.put?.[name] ?? []).map((item) => item.id),
    ...(change.delete?.[name] ?? []),
  ]
  const was: Record<string, Collections[K]> = before[name]
  const now: Record<string, Collections[K]> = current[name]
  const expected: Record<string, Collections[K]> = after[name]
  const puts: Collections[K][] = []
  const deletes: string[] = []

  for (const id of touched) {
    // Something changed this record again after the optimistic write; leave it be.
    if (now[id] !== expected[id]) continue
    const previous = was[id]
    if (previous) puts.push(previous)
    else deletes.push(id)
  }
  Object.assign(undo.put, { [name]: puts })
  Object.assign(undo.delete, { [name]: deletes })
}

/**
 * Undoes an optimistic change that failed to save. `before` and `after` are the
 * records either side of the change; records edited again since are kept.
 */
export function revertChange(
  current: Records,
  before: Records,
  after: Records,
  change: Change,
): Records {
  const undo: Required<Change> = { put: {}, delete: {} }
  for (const name of collectionNames) undoFor(name, change, current, before, after, undo)
  return applyChange(current, undo)
}

export function isEmptyChange(change: Change): boolean {
  return collectionNames.every(
    (name) => !change.put?.[name]?.length && !change.delete?.[name]?.length,
  )
}
