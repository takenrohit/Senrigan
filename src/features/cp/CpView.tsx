import { Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { hrefFor } from '../../app/router.ts'
import { useAccount } from '../../data/cloud/account.ts'
import type { CpApi } from '../../data/cp/cpApi.ts'
import { CpContext, createCpStore, useCp } from '../../data/cp/cpStore.ts'
import { useApp } from '../../data/store.ts'
import { Button, LinkButton } from '../../ui/Button.tsx'
import { Page } from '../../ui/Page.tsx'
import { ContestsCard } from './ContestsCard.tsx'
import { cpImport } from './cpImport.ts'
import styles from './CpView.module.css'
import { HandlesCard } from './HandlesCard.tsx'
import { ImportButton, ImportReview } from './ImportLists.tsx'
import { NewList } from './NewList.tsx'
import { ProblemList } from './ProblemList.tsx'

const DESCRIPTION = 'Your problem lists and upcoming contests on LeetCode and Codeforces.'

export function CpView() {
  const state = useAccount((store) => store.state)
  const backend = useAccount((store) => store.backend)

  if (state.status === 'off') {
    return (
      <Page title="CP">
        <p className={styles.note}>
          The CP tracker keeps your lists in your account, and accounts aren’t set up for this site.
        </p>
      </Page>
    )
  }

  if (state.status === 'checking') return <Page title="CP" />

  if (state.status === 'signedOut' || !backend) {
    return (
      <Page title="CP" description={DESCRIPTION}>
        <section className={styles.signIn}>
          <p className={styles.note}>
            Sign in to build problem lists and keep your LeetCode and Codeforces progress in one
            place.
          </p>
          <LinkButton href={hrefFor('account')} variant="primary">
            Sign in
          </LinkButton>
        </section>
        {/* Contests are public, so they show signed out too. */}
        {backend && <ContestsCard api={backend.cp} />}
      </Page>
    )
  }

  // Keyed by user, so another account never sees this one's lists.
  return <Tracker key={state.user.id} api={backend.cp} />
}

function Tracker({ api }: { api: CpApi }) {
  const notify = useApp((state) => state.notify)
  const [store] = useState(() => createCpStore(api, { notify }))

  useEffect(() => {
    void store.getState().load()
  }, [store])

  // A file being reviewed belongs to this visit to the page and this account.
  useEffect(() => () => cpImport.getState().reset(), [])

  return (
    <CpContext.Provider value={store}>
      <TrackerPage api={api} />
    </CpContext.Provider>
  )
}

function TrackerPage({ api }: { api: CpApi }) {
  const status = useCp((state) => state.status)
  const lists = useCp((state) => state.lists)
  const [creating, setCreating] = useState(false)
  const ready = status === 'ready'

  return (
    <Page
      title="CP"
      description={DESCRIPTION}
      actions={
        ready && (
          <>
            <ImportButton />
            {lists.length > 0 && (
              <Button onClick={() => setCreating(true)} disabled={creating}>
                <Plus size={14} aria-hidden="true" />
                New list
              </Button>
            )}
          </>
        )
      }
    >
      {status === 'loading' && (
        <output className={styles.loading} aria-label="Loading your lists">
          <span className={styles.skeleton} />
          <span className={styles.skeleton} />
        </output>
      )}
      {status === 'unavailable' && (
        <p className={styles.error} role="alert">
          Couldn’t load your lists. Reload the page to try again.
        </p>
      )}
      {ready && (
        <>
          <ImportReview />
          <ContestsCard api={api} />
          <HandlesCard />
          {(creating || lists.length === 0) && (
            <NewList first={lists.length === 0} onDone={() => setCreating(false)} />
          )}
          <div className={styles.lists}>
            {lists.map((list) => (
              <ProblemList key={list.id} list={list} />
            ))}
          </div>
        </>
      )}
    </Page>
  )
}
