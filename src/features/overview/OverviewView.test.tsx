import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryRepository } from '../../data/repository.ts'
import { createAppStore, StoreContext } from '../../data/store.ts'
import { formatDay } from '../../lib/format.ts'
import { buildWorkbook } from '../../test/workbooks.ts'
import { analyzeWorkbook } from '../../workbook/analyze.ts'
import { defaultKinds } from '../../workbook/extract.ts'
import { readWorkbook } from '../../workbook/read.ts'
import { OverviewView } from './OverviewView.tsx'

const analysis = analyzeWorkbook(
  readWorkbook(
    buildWorkbook([
      {
        name: 'Roadmap',
        rows: [
          ['Phase', 'Topic', 'Window', 'Done when'],
          ['Phase 1', 'Basics', 'Dec 17–31, 2026', 'Scripts run daily'],
          ['Phase 2', 'Containers', 'Jan 2027', 'Deploys are verified'],
        ],
      },
      {
        name: 'Checklist',
        rows: [
          ['Track', 'Item', 'Done'],
          ['Phase 1', 'Bash', true],
          ['Phase 1', 'Git', false],
          ['Phase 2', 'Docker', false],
        ],
      },
    ]),
    'tracker.xlsx',
  ),
)

async function renderOverview({ empty = false } = {}) {
  const store = createAppStore(memoryRepository(), { today: () => '2026-12-19' })
  await store.getState().hydrate()
  if (!empty) await store.getState().importWorkbook(analysis, defaultKinds(analysis))
  render(
    <StoreContext.Provider value={store}>
      <OverviewView />
    </StoreContext.Provider>,
  )
  return { store, user: userEvent.setup() }
}

describe('OverviewView', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 19, 10))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('invites an import when there is nothing yet', async () => {
    await renderOverview({ empty: true })

    expect(screen.getByRole('heading', { name: 'Start with a spreadsheet' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Import a spreadsheet' })).toHaveAttribute(
      'href',
      '#/import',
    )
  })

  it('shows totals, activity and the goal in progress', async () => {
    await renderOverview()

    expect(screen.getByText('Tasks done').nextElementSibling).toHaveTextContent('1/ 3')
    expect(screen.getByRole('grid', { name: 'Tasks done per day' })).toBeInTheDocument()

    const now = screen.getByRole('region', { name: 'Now' })
    expect(within(now).getByRole('link', { name: 'Basics' })).toBeInTheDocument()
    expect(within(now).getByText('12 days left')).toBeInTheDocument()
    expect(within(now).getByRole('checkbox', { name: 'Git' })).not.toBeChecked()

    const goals = screen.getByRole('region', { name: 'Goals' })
    expect(within(goals).getByRole('link', { name: /Containers/ })).toBeInTheDocument()
  })

  it('ticks off a task from the current goal and keeps it in view', async () => {
    const { user } = await renderOverview()
    const now = screen.getByRole('region', { name: 'Now' })

    await user.click(within(now).getByRole('checkbox', { name: 'Git' }))

    expect(within(now).getByRole('checkbox', { name: 'Git' })).toBeChecked()
    expect(screen.getByText('Tasks done').nextElementSibling).toHaveTextContent('2/ 3')
    expect(within(now).getByRole('img', { name: '100% done' })).toBeInTheDocument()
    expect(screen.getByLabelText(`1 task done, ${formatDay('2026-12-19')}`)).toHaveAttribute(
      'data-today',
    )
  })

  it('moves on to the next goal when the page is opened again', async () => {
    const { store } = await renderOverview()
    const git = Object.values(store.getState().tasks).find((task) => task.title === 'Git')!

    act(() => store.getState().toggleTask(git.id))
    expect(
      within(screen.getByRole('region', { name: 'Now' })).getByRole('link', { name: 'Basics' }),
    ).toBeInTheDocument()

    cleanup()
    render(
      <StoreContext.Provider value={store}>
        <OverviewView />
      </StoreContext.Provider>,
    )
    expect(
      within(screen.getByRole('region', { name: 'Now' })).getByRole('link', { name: 'Containers' }),
    ).toBeInTheDocument()
  })
})
