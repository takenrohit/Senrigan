import {
  FileSpreadsheet,
  LayoutGrid,
  ListChecks,
  Search,
  Target,
  type LucideIcon,
} from 'lucide-react'
import { paletteStore } from '../features/palette/paletteStore.ts'
import { Mark } from '../ui/Mark.tsx'
import { hrefFor, type Route } from './router.ts'
import styles from './Sidebar.module.css'

const items: { route: Route; label: string; icon: LucideIcon }[] = [
  { route: 'overview', label: 'Overview', icon: LayoutGrid },
  { route: 'tasks', label: 'Tasks', icon: ListChecks },
  { route: 'goals', label: 'Goals', icon: Target },
  { route: 'import', label: 'Import', icon: FileSpreadsheet },
]

interface SidebarProps {
  current: Route
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent)

export function Sidebar({ current }: SidebarProps) {
  return (
    <div className={styles.sidebar}>
      <a className={styles.brand} href={hrefFor('overview')} aria-label="Senrigan home">
        <Mark />
        <span className={styles.wordmark}>senrigan</span>
      </a>
      <nav aria-label="Primary" className={styles.nav}>
        {items.map(({ route, label, icon: Icon }) => (
          <a
            key={route}
            href={hrefFor(route)}
            className={styles.link}
            aria-current={route === current ? 'page' : undefined}
          >
            <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
            <span className={styles.label}>{label}</span>
          </a>
        ))}
      </nav>
      <button
        type="button"
        className={styles.search}
        aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
        onClick={() => paletteStore.getState().setOpen(true)}
      >
        <Search size={16} strokeWidth={1.75} aria-hidden="true" />
        <span className={styles.label}>Search</span>
        <kbd className={styles.shortcut}>{isMac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
    </div>
  )
}
