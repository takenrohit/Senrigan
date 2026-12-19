import { useEffect, type ReactNode } from 'react'
import { useApp, useAppStore } from '../data/store.ts'
import { GoalsView } from '../features/goals/GoalsView.tsx'
import { FileDrop } from '../features/import/FileDrop.tsx'
import { ImportView } from '../features/import/ImportView.tsx'
import { TasksView } from '../features/tasks/TasksView.tsx'
import { Page } from '../ui/Page.tsx'
import { Toaster } from '../ui/Toaster.tsx'
import styles from './App.module.css'
import { navigate, useLocation, type Route } from './router.ts'
import { Sidebar } from './Sidebar.tsx'

const views: Record<Route, () => ReactNode> = {
  overview: () => <Page title="Overview" />,
  tasks: () => <TasksView />,
  goals: () => <GoalsView />,
  import: () => <ImportView onImported={() => navigate('tasks')} />,
}

export function App() {
  const store = useAppStore()
  const status = useApp((state) => state.status)
  const { route } = useLocation()
  const View = views[route]

  useEffect(() => {
    void store.getState().hydrate()
  }, [store])

  return (
    <div className={styles.shell}>
      <Sidebar current={route} />
      <main className={styles.main}>
        {status === 'unavailable' && (
          <p className={styles.notice} role="alert">
            This browser blocked local storage, so changes will be lost when the tab closes.
          </p>
        )}
        <View />
      </main>
      <FileDrop />
      <Toaster />
    </div>
  )
}
