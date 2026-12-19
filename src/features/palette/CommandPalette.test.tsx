import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryRepository } from '../../data/repository.ts'
import { createAppStore, StoreContext } from '../../data/store.ts'
import { buildWorkbook, excelDate } from '../../test/workbooks.ts'
import { analyzeWorkbook } from '../../workbook/analyze.ts'
import { defaultKinds } from '../../workbook/extract.ts'
import { readWorkbook } from '../../workbook/read.ts'
import { CommandPalette } from './CommandPalette.tsx'
import { paletteStore } from './paletteStore.ts'

const analysis = analyzeWorkbook(
  readWorkbook(
    buildWorkbook([
      {
        name: 'Roadmap',
        rows: [
          ['Phase', 'Topic', 'Window'],
          ['Phase 1', 'Linux basics', 'Dec 17–31, 2026'],
          ['Phase 2', 'Containers', 'Jan 2027'],
        ],
      },
      {
        name: 'Checklist',
        rows: [
          ['Track', 'Item', 'Done'],
          ['Phase 1', 'Bash scripting', false],
          ['Phase 1', 'Git and GitHub workflow', false],
          ['Phase 2', 'Docker and Compose', false],
        ],
      },
      {
        name: 'Log',
        rows: [
          ['Date', 'DSA (60)'],
          [excelDate('2026-12-17'), 30],
        ],
      },
    ]),
    'tracker.xlsx',
  ),
)

async function renderPalette() {
  const store = createAppStore(memoryRepository(), { today: () => '2026-12-19' })
  await store.getState().importWorkbook(analysis, defaultKinds(analysis))
  render(
    <StoreContext.Provider value={store}>
      <CommandPalette />
    </StoreContext.Provider>,
  )
  return { store, user: userEvent.setup() }
}

const task = (store: Awaited<ReturnType<typeof renderPalette>>['store'], title: string) =>
  Object.values(store.getState().tasks).find((candidate) => candidate.title === title)!

describe('CommandPalette', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 19, 10))
    window.location.hash = ''
  })

  afterEach(() => {
    act(() => paletteStore.getState().setOpen(false))
    vi.useRealTimers()
  })

  it('opens with Ctrl+K, ready to type, with the next tasks suggested', async () => {
    const { user } = await renderPalette()

    await user.keyboard('{Control>}k{/Control}')

    const input = screen.getByRole('combobox', { name: 'Search tasks, goals and actions' })
    expect(input).toHaveFocus()
    const upNext = screen.getByRole('group', { name: 'Up next' })
    expect(
      within(upNext)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Bash scriptingPhase 1', 'Git and GitHub workflowPhase 1'])
    expect(screen.getByRole('option', { name: /Bash scripting/ })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  it('searches and highlights what matched', async () => {
    const { user } = await renderPalette()
    act(() => paletteStore.getState().setOpen(true))

    await user.keyboard('docker')

    const option = screen.getByRole('option', { selected: true })
    expect(option).toHaveTextContent('Docker and ComposePhase 2')
    expect(within(option).getByText('Docker', { selector: 'mark' })).toBeInTheDocument()
  })

  it('ticks a task off with Enter and offers to undo it', async () => {
    const { store, user } = await renderPalette()
    act(() => paletteStore.getState().setOpen(true))

    await user.keyboard('git{Enter}')

    expect(task(store, 'Git and GitHub workflow').done).toBe(true)
    expect(paletteStore.getState().open).toBe(false)
    const toast = store.getState().toasts.at(-1)
    expect(toast?.message).toBe('Ticked off “Git and GitHub workflow”.')
    act(() => toast?.action?.run())
    expect(task(store, 'Git and GitHub workflow').done).toBe(false)
  })

  it('shows a task in its list with Shift+Enter', async () => {
    const { store, user } = await renderPalette()
    act(() => paletteStore.getState().setOpen(true))

    await user.keyboard('bash{Shift>}{Enter}{/Shift}')

    expect(window.location.hash).toBe(`#/tasks?task=${task(store, 'Bash scripting').id}`)
    expect(task(store, 'Bash scripting').done).toBe(false)
  })

  it('moves through results with the arrow keys and runs pages and actions', async () => {
    const { store, user } = await renderPalette()
    act(() => paletteStore.getState().setOpen(true))

    await user.keyboard('go to g')
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Go to Goals')
    await user.keyboard('{Enter}')
    expect(window.location.hash).toBe('#/goals')

    act(() => paletteStore.getState().setOpen(true))
    await user.keyboard('log dsa{Enter}')
    const [track] = Object.values(store.getState().tracks)
    expect(store.getState().timeEntries[`${track!.id}:2026-12-19`]?.minutes).toBe(15)
  })

  it('says when nothing matches', async () => {
    const { user } = await renderPalette()
    act(() => paletteStore.getState().setOpen(true))

    await user.keyboard('zzzz')

    expect(screen.getByText('Nothing matches “zzzz”.')).toBeInTheDocument()
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
  })
})
