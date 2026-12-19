import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { applyChange, byId, emptyRecords, isEmptyChange } from './records.ts'
import { collectionNames, type Change, type Collections, type Records } from './types.ts'

export interface Repository {
  load(): Promise<Records>
  /** Applies every write in one transaction. */
  apply(change: Change): Promise<void>
}

interface Schema extends DBSchema {
  sources: { key: string; value: Collections['sources'] }
  goals: { key: string; value: Collections['goals'] }
  tasks: { key: string; value: Collections['tasks'] }
  tracks: { key: string; value: Collections['tracks'] }
  timeEntries: { key: string; value: Collections['timeEntries'] }
  dayNotes: { key: string; value: Collections['dayNotes'] }
}

const VERSION = 1

export function indexedDbRepository(name = 'senrigan'): Repository {
  let connection: Promise<IDBPDatabase<Schema>> | null = null
  const open = () =>
    (connection ??= openDB<Schema>(name, VERSION, {
      upgrade(db) {
        for (const store of collectionNames) db.createObjectStore(store, { keyPath: 'id' })
      },
    }))

  return {
    async load() {
      const db = await open()
      const tx = db.transaction(collectionNames, 'readonly')
      const records = emptyRecords()
      await Promise.all(
        collectionNames.map(async (store) => {
          Object.assign(records, { [store]: byId(await tx.objectStore(store).getAll()) })
        }),
      )
      await tx.done
      return records
    },

    async apply(change) {
      if (isEmptyChange(change)) return
      const db = await open()
      const tx = db.transaction(collectionNames, 'readwrite')
      const writes: Promise<unknown>[] = []

      for (const store of collectionNames) {
        // Each store holds its own entity type; idb can't relate the two through a union.
        const objects = tx.objectStore(store) as unknown as {
          put(value: unknown): Promise<unknown>
          delete(key: string): Promise<unknown>
        }
        for (const id of change.delete?.[store] ?? []) writes.push(objects.delete(id))
        for (const value of change.put?.[store] ?? []) writes.push(objects.put(value))
      }
      await Promise.all([...writes, tx.done])
    },
  }
}

export interface MemoryRepository extends Repository {
  readonly records: Records
  /** Makes the next `times` writes reject, to exercise failure handling. */
  failNext(times?: number): void
}

export function memoryRepository(initial: Records = emptyRecords()): MemoryRepository {
  let records = initial
  let failures = 0

  return {
    async load() {
      return records
    },
    async apply(change) {
      await Promise.resolve()
      if (failures > 0) {
        failures--
        throw new Error('Write failed')
      }
      records = applyChange(records, change)
    },
    failNext(times = 1) {
      failures = times
    },
    get records() {
      return records
    },
  }
}
