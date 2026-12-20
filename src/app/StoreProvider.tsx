import { useEffect, useState, type ReactNode } from 'react'
import { accountStore, useAccount } from '../data/cloud/account.ts'
import { cloudRepository, withLocalUpload } from '../data/cloud/cloudRepository.ts'
import { indexedDbRepository, type Repository } from '../data/repository.ts'
import { createAppStore, StoreContext, type AppStore } from '../data/store.ts'
import { plural } from '../lib/format.ts'

/** Holds the app in its loading state until we know who is signed in. */
const waiting: Repository = {
  load: () => new Promise(() => {}),
  apply: () => Promise.reject(new Error('Not ready yet')),
}

function currentStore(): AppStore {
  const { state, backend } = accountStore.getState()
  if (state.status === 'checking') return createAppStore(waiting)
  if (state.status !== 'signedIn' || !backend) return createAppStore(indexedDbRepository())

  const store: AppStore = createAppStore(
    withLocalUpload(cloudRepository(backend.records), indexedDbRepository(), (count) =>
      store.getState().notify({
        message: `Copied ${plural(count, 'record')} from this browser into your account.`,
      }),
    ),
  )
  return store
}

/**
 * Signed in, records live in the account's database; signed out, in this
 * browser. A change of account swaps the whole store, so nothing leaks between them.
 */
export function StoreProvider({ children }: { children: ReactNode }) {
  const key = useAccount(({ state }) =>
    state.status === 'signedIn' ? `user:${state.user.id}` : state.status,
  )
  const [current, setCurrent] = useState(() => ({ key, store: currentStore() }))
  if (current.key !== key) setCurrent({ key, store: currentStore() })

  useEffect(() => {
    void accountStore.getState().start()
  }, [])

  return <StoreContext.Provider value={current.store}>{children}</StoreContext.Provider>
}
