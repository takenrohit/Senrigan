import {
  CircleCheck,
  Circle,
  Clock,
  CodeXml,
  FileSpreadsheet,
  LayoutGrid,
  ListChecks,
  Target,
  Upload,
  type LucideIcon,
} from 'lucide-react'
import { navigate, type Route } from '../../app/router.ts'
import { currentGoal } from '../../data/goals.ts'
import { groupTasks, progressOf } from '../../data/selectors.ts'
import type { App } from '../../data/store.ts'
import type { ISODate } from '../../lib/dates.ts'
import { formatMinutes, truncate } from '../../lib/format.ts'
import { fuzzyMatch } from './fuzzy.ts'

export interface Command {
  id: string
  title: string
  /** Shown on the right, e.g. the task's goal. */
  hint?: string
  /** Searched along with the title but not shown. */
  keywords?: string
  icon: LucideIcon
  /** What Enter does, for the footer: "open", "tick off". */
  verb: string
  /** Enter. */
  run(): void
  /** Shift+Enter: show the item in its list instead. */
  reveal?(): void
}

export interface Section {
  name: string
  items: { command: Command; indices: number[] }[]
}

const PAGES: { route: Route; title: string; icon: LucideIcon }[] = [
  { route: 'overview', title: 'Go to Overview', icon: LayoutGrid },
  { route: 'tasks', title: 'Go to Tasks', icon: ListChecks },
  { route: 'goals', title: 'Go to Goals', icon: Target },
  { route: 'cp', title: 'Go to CP', icon: CodeXml },
  { route: 'import', title: 'Go to Import', icon: FileSpreadsheet },
]

const LOG_STEP = 15
const SUGGESTED = 5
const PER_SECTION = 8

export interface Commands {
  sections: Record<string, Command[]>
  /** Shown before anything is typed. */
  suggested: Command[]
}

export function buildCommands(app: App, today: ISODate, openFile: () => void): Commands {
  const groups = groupTasks(app.goals, app.tasks, app.sources)

  const pages = PAGES.map<Command>(({ route, title, icon }) => ({
    id: `page:${route}`,
    title,
    icon,
    verb: 'open',
    run: () => navigate(route),
  }))

  const actions: Command[] = [
    {
      id: 'import',
      title: 'Import a spreadsheet…',
      keywords: 'upload excel xlsx csv file',
      icon: Upload,
      verb: 'choose a file',
      run: openFile,
    },
    ...Object.values(app.tracks)
      .toSorted((a, b) => a.order - b.order)
      .map<Command>((track) => ({
        id: `log:${track.id}`,
        title: `Log ${LOG_STEP} minutes of ${track.name}`,
        keywords: 'time add track',
        icon: Clock,
        verb: 'log it',
        run: () => {
          const logged = app.timeEntries[`${track.id}:${today}`]?.minutes ?? 0
          app.setMinutes(track.id, today, logged + LOG_STEP)
          app.notify({
            message: `Logged ${LOG_STEP} min of ${track.name}. ${formatMinutes(logged + LOG_STEP)} today.`,
          })
        },
      })),
  ]

  const goals = groups.flatMap(({ goal, tasks }) => {
    if (!goal) return []
    const { done, total } = progressOf(tasks)
    return [
      {
        id: `goal:${goal.id}`,
        title: goal.title,
        hint: `${done}/${total}`,
        keywords: goal.code ?? undefined,
        icon: Target,
        verb: 'open its tasks',
        run: () => navigate('tasks', { goal: goal.id }),
      } satisfies Command,
    ]
  })

  const taskCommand = (task: App['tasks'][string]): Command => {
    const goal = task.goalId ? app.goals[task.goalId] : undefined
    return {
      id: `task:${task.id}`,
      title: task.title,
      hint: goal ? (goal.code ?? truncate(goal.title, 28)) : undefined,
      keywords: [goal?.title, ...task.tags].filter(Boolean).join(' '),
      icon: task.done ? CircleCheck : Circle,
      verb: task.done ? 'reopen' : 'tick off',
      run: () => {
        app.toggleTask(task.id)
        app.notify({
          message: `${task.done ? 'Reopened' : 'Ticked off'} “${truncate(task.title, 40)}”.`,
          action: { label: 'Undo', run: () => app.toggleTask(task.id) },
        })
      },
      reveal: () => navigate('tasks', { task: task.id }),
    }
  }

  const tasks = groups.flatMap((group) => group.tasks.map(taskCommand))

  const goalGroups = groups.flatMap(({ goal, tasks: list }) =>
    goal ? [{ goal, tasks: list }] : [],
  )
  const now = currentGoal(goalGroups, today)
  const suggested = (now?.tasks ?? [])
    .filter((task) => !task.done)
    .slice(0, SUGGESTED)
    .map(taskCommand)

  return { sections: { Pages: pages, Actions: actions, Goals: goals, Tasks: tasks }, suggested }
}

/**
 * Filters and ranks commands for a query. Sections are ordered by their best
 * match, so Enter runs the most likely command. With no query, it shows the
 * pages, the actions and the next few tasks of the current goal.
 */
export function search({ sections, suggested }: Commands, query: string): Section[] {
  const plain = (command: Command) => ({ command, indices: [] })

  if (!query.trim()) {
    return [
      { name: 'Up next', items: suggested.map(plain) },
      { name: 'Pages', items: (sections.Pages ?? []).map(plain) },
      { name: 'Actions', items: (sections.Actions ?? []).map(plain) },
    ].filter((section) => section.items.length > 0)
  }

  return Object.entries(sections)
    .map(([name, commands]) => {
      const scored = commands.flatMap((command) => {
        const text = [command.title, command.keywords, command.hint].filter(Boolean).join(' ')
        const match = fuzzyMatch(query, text)
        if (!match) return []
        const indices = match.indices.filter((index) => index < command.title.length)
        return [{ command, indices, score: match.score }]
      })
      scored.sort((a, b) => b.score - a.score)
      return { name, top: scored[0]?.score ?? -Infinity, items: scored.slice(0, PER_SECTION) }
    })
    .filter((section) => section.items.length > 0)
    .toSorted((a, b) => b.top - a.top)
    .map(({ name, items }) => ({
      name,
      items: items.map(({ command, indices }) => ({ command, indices })),
    }))
}
