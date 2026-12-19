import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { memoryRepository } from '../../data/repository.ts'
import { createAppStore, StoreContext } from '../../data/store.ts'
import { buildWorkbook } from '../../test/workbooks.ts'
import { analyzeWorkbook } from '../../workbook/analyze.ts'
import { defaultKinds } from '../../workbook/extract.ts'
import { readWorkbook } from '../../workbook/read.ts'
import { TasksView } from './TasksView.tsx'

const analysis = analyzeWorkbook(
  readWorkbook(
    buildWorkbook([
      {
        name: 'Roadmap',
        rows: [
          ['Phase', 'Topic', 'Window'],
          ['Phase 1', 'Basics', 'Jan 2027'],
          ['Phase 2', 'Containers', 'Feb 2027'],
        ],
      },
      {
        name: 'Checklist',
        rows: [
          ['Track', 'Item', 'Kind', 'Done'],
          ['Phase 1', 'Bash', 'Learn', true],
          ['Phase 1', 'Git', 'Learn', false],
          ['Phase 2', 'Docker', 'Learn', false],
        ],
      },
    ]),
    'tracker.xlsx',
  ),
)

async function renderTasks() {
  const store = createAppStore(memoryRepository(), { today: () => '2027-01-05' })
  await store.getState().importWorkbook(analysis, defaultKinds(analysis))
  render(
    <StoreContext.Provider value={store}>
      <TasksView />
    </StoreContext.Provider>,
  )
  return { store, user: userEvent.setup() }
}

const group = (name: RegExp) => screen.getByRole('list', { name })

describe('TasksView', () => {
  it('lists tasks under their goals', async () => {
    await renderTasks()

    expect(screen.getByText(/of 3 tasks done/)).toHaveTextContent('1 of 3 tasks done')
    expect(screen.getByRole('button', { name: /Phase 1\s*Basics/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(
      within(group(/Basics/))
        .getAllByRole('checkbox')
        .map((box) => box.getAttribute('aria-label')),
    ).toEqual(['Bash', 'Git'])
    expect(screen.getByRole('checkbox', { name: 'Bash' })).toBeChecked()
  })

  it('ticks a task off', async () => {
    const { store, user } = await renderTasks()

    await user.click(screen.getByRole('checkbox', { name: 'Git' }))

    expect(screen.getByRole('checkbox', { name: 'Git' })).toBeChecked()
    expect(screen.getByText(/of 3 tasks done/)).toHaveTextContent('2 of 3 tasks done')
    const git = Object.values(store.getState().tasks).find((task) => task.title === 'Git')
    expect(git).toMatchObject({ done: true, completedOn: '2027-01-05' })
  })

  it('hides done tasks on request', async () => {
    const { user } = await renderTasks()

    await user.click(screen.getByRole('button', { name: 'Hide done' }))

    expect(screen.getByRole('button', { name: 'Hide done' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.queryByRole('checkbox', { name: 'Bash' })).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Git' })).toBeInTheDocument()
  })

  it('adds a task to a goal', async () => {
    const { user } = await renderTasks()
    const containers = screen.getByRole('list', { name: /Containers/ }).parentElement!

    await user.click(within(containers).getByRole('button', { name: 'Add a task' }))
    await user.keyboard('Write a Dockerfile{Enter}')

    expect(
      within(group(/Containers/)).getByRole('checkbox', { name: 'Write a Dockerfile' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'New task in Containers' })).toHaveValue('')
  })

  it('collapses a goal', async () => {
    const { user } = await renderTasks()
    const header = screen.getByRole('button', { name: /Phase 2\s*Containers/ })

    await user.click(header)

    expect(header).toHaveAttribute('aria-expanded', 'false')
    expect(group(/Containers/).closest('[inert]')).not.toBeNull()
  })

  it('deletes a task', async () => {
    const { store, user } = await renderTasks()

    await user.click(screen.getByRole('button', { name: 'Delete “Docker”' }))

    expect(screen.queryByRole('checkbox', { name: 'Docker' })).not.toBeInTheDocument()
    act(() => store.getState().toasts.at(-1)?.action?.run())
    expect(screen.getByRole('checkbox', { name: 'Docker' })).toBeInTheDocument()
  })
})
