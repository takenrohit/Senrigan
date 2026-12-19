import { render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryRepository } from '../../data/repository.ts'
import { createAppStore, StoreContext } from '../../data/store.ts'
import { buildWorkbook } from '../../test/workbooks.ts'
import { analyzeWorkbook } from '../../workbook/analyze.ts'
import { defaultKinds } from '../../workbook/extract.ts'
import { readWorkbook } from '../../workbook/read.ts'
import { GoalsView } from './GoalsView.tsx'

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
          ['Reading', 'SRE book', true],
        ],
      },
    ]),
    'tracker.xlsx',
  ),
)

async function renderGoals() {
  const store = createAppStore(memoryRepository())
  await store.getState().importWorkbook(analysis, defaultKinds(analysis))
  render(
    <StoreContext.Provider value={store}>
      <GoalsView />
    </StoreContext.Provider>,
  )
}

const card = (title: string) => screen.getByRole('link', { name: title }).closest('li')!

describe('GoalsView', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 19, 10))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows each goal with its progress, window and outcome', async () => {
    await renderGoals()

    expect(screen.getByText(/goals ·/)).toHaveTextContent('3 goals · 1 done')

    const basics = within(card('Basics'))
    expect(basics.getByRole('img', { name: '50% done' })).toBeInTheDocument()
    expect(basics.getByText('Phase 1')).toBeInTheDocument()
    expect(basics.getByText('12 days left')).toBeInTheDocument()
    expect(basics.getByText('Scripts run daily')).toBeInTheDocument()
    expect(basics.getByText(/of 2 tasks/)).toHaveTextContent('1 of 2 tasks')

    expect(within(card('Containers')).getByText('Starts in 13 days')).toBeInTheDocument()
    expect(within(card('Reading')).getByText('Done')).toBeInTheDocument()
  })

  it('links each goal to its tasks', async () => {
    await renderGoals()

    const href = screen.getByRole('link', { name: 'Containers' }).getAttribute('href')
    expect(href).toMatch(/^#\/tasks\?goal=/)
  })
})
