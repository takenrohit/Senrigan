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

export function isEmptyChange(change: Change): boolean {
  return collectionNames.every(
    (name) => !change.put?.[name]?.length && !change.delete?.[name]?.length,
  )
}
