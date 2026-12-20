import { emptyRecords, isEmptyChange } from '../records.ts'
import type { Repository } from '../repository.ts'
import { collectionNames, type Change, type CollectionName, type Records } from '../types.ts'

export interface RecordRow {
  collection: CollectionName
  id: string
  data: unknown
}

export interface RecordKey {
  collection: CollectionName
  id: string
}

/** The two calls Senrigan makes to the `records` table. See migrations/. */
export interface RecordsApi {
  /** Rows `from` to `to`, inclusive, in a stable order. */
  page(from: number, to: number): Promise<RecordRow[]>
  /** Runs the `apply_change` database function: one transaction for the whole change. */
  applyChange(puts: RecordRow[], deletes: RecordKey[]): Promise<void>
}

const PAGE_SIZE = 500

function isCollection(name: string): name is CollectionName {
  return (collectionNames as string[]).includes(name)
}

/** Stores records in the signed-in user's rows of the backend database. */
export function cloudRepository(api: RecordsApi): Repository {
  return {
    async load() {
      const records = emptyRecords()
      for (let from = 0; ; from += PAGE_SIZE) {
        const rows = await api.page(from, from + PAGE_SIZE - 1)
        for (const row of rows) {
          if (isCollection(row.collection)) {
            Object.assign(records[row.collection], { [row.id]: row.data })
          }
        }
        if (rows.length < PAGE_SIZE) return records
      }
    },

    async apply(change) {
      if (isEmptyChange(change)) return
      const puts = collectionNames.flatMap((collection) =>
        (change.put?.[collection] ?? []).map((item) => ({ collection, id: item.id, data: item })),
      )
      const deletes = collectionNames.flatMap((collection) =>
        (change.delete?.[collection] ?? []).map((id) => ({ collection, id })),
      )
      await api.applyChange(puts, deletes)
    },
  }
}

export function countRecords(records: Records): number {
  return collectionNames.reduce((sum, name) => sum + Object.keys(records[name]).length, 0)
}

function everything(records: Records): Change {
  return {
    put: Object.fromEntries(collectionNames.map((name) => [name, Object.values(records[name])])),
  }
}

/**
 * The first time an account is used on a device that already has local data,
 * that data is copied into the account. The copy in the browser stays as it is.
 */
export function withLocalUpload(
  cloud: Repository,
  local: Repository,
  onUploaded: (count: number) => void,
): Repository {
  return {
    async load() {
      const remote = await cloud.load()
      if (countRecords(remote) > 0) return remote

      const saved = await local.load().catch(() => emptyRecords())
      const count = countRecords(saved)
      if (count === 0) return remote

      await cloud.apply(everything(saved))
      onUploaded(count)
      return saved
    },
    apply: (change) => cloud.apply(change),
  }
}
