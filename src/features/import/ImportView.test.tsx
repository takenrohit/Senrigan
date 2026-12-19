import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { memoryRepository } from '../../data/repository.ts'
import { createAppStore, StoreContext } from '../../data/store.ts'
import { buildWorkbook } from '../../test/workbooks.ts'
import { ImportView } from './ImportView.tsx'
import { importSession } from './session.ts'

const workbook = buildWorkbook([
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
      ['Track', 'Item', 'Done'],
      ['Phase 1', 'Bash', true],
      ['Phase 1', 'Git', false],
      ['Phase 2', 'Docker', false],
    ],
  },
  { name: 'Empty', rows: [['Date', 'Org', 'Status']] },
])

function file(name = 'tracker.xlsx', bytes: BlobPart = workbook) {
  return new File([bytes], name)
}

async function open(input: File) {
  await act(() => importSession.getState().open(input))
}

function renderView() {
  const store = createAppStore(memoryRepository())
  render(
    <StoreContext.Provider value={store}>
      <ImportView />
    </StoreContext.Provider>,
  )
  return store
}

describe('ImportView', () => {
  afterEach(() => {
    importSession.getState().reset()
  })

  it('reviews a workbook sheet by sheet', async () => {
    renderView()
    await open(file())

    expect(screen.getByRole('heading', { name: 'tracker.xlsx' })).toBeInTheDocument()
    expect(
      screen.getByText('“Phase” matches “Track” in Checklist, so each row is a goal.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Creates 2 goals and 3 tasks.')).toBeInTheDocument()
    expect(screen.getByText('Only a header row so far.')).toBeInTheDocument()
  })

  it('updates the summary when a sheet is skipped', async () => {
    const user = userEvent.setup()
    renderView()
    await open(file())

    const checklist = screen.getByRole('radiogroup', { name: 'Import Checklist as' })
    await user.click(within(checklist).getByRole('radio', { name: 'Skip' }))

    expect(screen.getByText('Creates 2 goals.')).toBeInTheDocument()
  })

  it('saves the import and lists the file', async () => {
    const user = userEvent.setup()
    const store = renderView()
    await open(file())

    await user.click(screen.getByRole('button', { name: 'Import' }))

    expect(await screen.findByText('Imported files')).toBeInTheDocument()
    expect(screen.getByText('tracker.xlsx')).toBeInTheDocument()
    expect(Object.values(store.getState().tasks).map((task) => [task.title, task.done])).toEqual([
      ['Bash', true],
      ['Git', false],
      ['Docker', false],
    ])
  })

  it('explains files it cannot read', async () => {
    renderView()

    await open(file('notes.txt', 'hello'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'notes.txt: Senrigan reads .xlsx, .xlsm, .xls, .ods and .csv files.',
    )

    await open(file('broken.xlsx', new Uint8Array([80, 75, 3, 4, 1, 2])))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'may be password-protected or damaged',
    )
  })
})
