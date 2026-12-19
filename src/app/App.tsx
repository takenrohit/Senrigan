import type { ReactNode } from 'react'
import { Page } from '../ui/Page.tsx'
import styles from './App.module.css'
import { useLocation, type Route } from './router.ts'
import { Sidebar } from './Sidebar.tsx'

const views: Record<Route, () => ReactNode> = {
  overview: () => <Page title="Overview" />,
  tasks: () => <Page title="Tasks" />,
  goals: () => <Page title="Goals" />,
  import: () => <Page title="Import" />,
}

export function App() {
  const { route } = useLocation()
  const View = views[route]

  return (
    <div className={styles.shell}>
      <Sidebar current={route} />
      <main className={styles.main}>
        <View />
      </main>
    </div>
  )
}
