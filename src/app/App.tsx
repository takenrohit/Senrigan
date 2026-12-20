import { useEffect, type ReactNode } from 'react'
import { useAccount } from '../data/cloud/account.ts'
import { useApp, useAppStore } from '../data/store.ts'
import { AccountView } from '../features/account/AccountView.tsx'
import { resetToken } from '../features/account/resetToken.ts'
import { CpView } from '../features/cp/CpView.tsx'
import { GoalsView } from '../features/goals/GoalsView.tsx'
import { FileDrop } from '../features/import/FileDrop.tsx'
import { ImportView } from '../features/import/ImportView.tsx'
import { OverviewView } from '../features/overview/OverviewView.tsx'
import { CommandPalette } from '../features/palette/CommandPalette.tsx'
import { TasksView } from '../features/tasks/TasksView.tsx'
import { spotlightClass, useSpotlight } from '../ui/Spotlight.tsx'
import { Toaster } from '../ui/Toaster.tsx'
import styles from './App.module.css'
import { navigate, useLocation, type Route } from './router.ts'
import { Sidebar } from './Sidebar.tsx'

const views: Record<Route, () => ReactNode> = {
  overview: () => <OverviewView />,
  tasks: () => <TasksView />,
  goals: () => <GoalsView />,
  cp: () => <CpView />,
  import: () => <ImportView onImported={() => navigate('overview')} />,
  account: () => <AccountView />,
}

export function App() {
  const store = useAppStore()
  const status = useApp((state) => state.status)
  const signedIn = useAccount(({ state }) => state.status === 'signedIn')
  const { route } = useLocation()
  const View = views[route]
  // The light is kept to the overview, the one page built around looking.
  const spotlight = useSpotlight<HTMLElement>(route === 'overview')

  useEffect(() => {
    void store.getState().hydrate()
  }, [store])

  useEffect(() => {
    if (resetToken()) navigate('account')
  }, [])

  return (
    <div className={styles.shell}>
      <Sidebar current={route} />
      <main
        ref={spotlight}
        className={route === 'overview' ? `${styles.main} ${spotlightClass}` : styles.main}
      >
        {status === 'unavailable' && (
          <p className={styles.notice} role="alert">
            {signedIn
              ? 'Couldn’t reach your Senrigan account. Reload to try again; nothing you change now will be saved.'
              : 'This browser blocked local storage, so changes will be lost when the tab closes.'}
          </p>
        )}
        <View />
      </main>
      <FileDrop />
      <CommandPalette />
      <Toaster />
    </div>
  )
}
