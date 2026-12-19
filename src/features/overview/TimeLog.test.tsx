import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryRepository } from '../../data/repository.ts'
import { createAppStore, StoreContext, useApp } from '../../data/store.ts'
import { buildWorkbook, excelDate } from '../../test/workbooks.ts'
import { analyzeWorkbook } from '../../workbook/analyze.ts'
import { defaultKinds } from '../../workbook/extract.ts'
import { readWorkbook } from '../../workbook/read.ts'
import { TimeLog } from './TimeLog.tsx'

const analysis = analyzeWorkbook(
  readWorkbook(
    buildWorkbook([
      {
        name: 'Daily Log',
        rows: [
          ['Date', 'DSA (60)', 'DevOps (100)', 'Parallel study'],
          [excelDate('2026-12-18'), 45, null, 'OS + OOP'],
          [excelDate('2026-12-19'), null, null, 'CP Math + revision'],
        ],
      },
    ]),
    'log.xlsx',
  ),
)

function Connected() {
  const tracks = useApp((state) => state.tracks)
  const timeEntries = useApp((state) => state.timeEntries)
  const dayNotes = useApp((state) => state.dayNotes)
  return (
    <TimeLog
      tracks={Object.values(tracks).toSorted((a, b) => a.order - b.order)}
      timeEntries={timeEntries}
      dayNotes={Object.values(dayNotes)}
      today="2026-12-19"
    />
  )
}

async function renderLog() {
  const store = createAppStore(memoryRepository())
  await store.getState().importWorkbook(analysis, defaultKinds(analysis))
  render(
    <StoreContext.Provider value={store}>
      <Connected />
    </StoreContext.Provider>,
  )
  return { store, user: userEvent.setup() }
}

describe('TimeLog', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 19, 10))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows today against the daily target, with the day note', async () => {
    await renderLog()

    expect(screen.getByText('/ 160 min').parentElement).toHaveTextContent('0/ 160 min')
    expect(screen.getByText('CP Math + revision')).toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: 'Minutes of DSA on Today' })).toHaveValue(0)
  })

  it('adds time in steps and accepts exact minutes', async () => {
    const { user } = await renderLog()

    await user.click(screen.getByRole('button', { name: '15 more minutes of DSA' }))
    await user.click(screen.getByRole('button', { name: '15 more minutes of DSA' }))
    expect(screen.getByRole('spinbutton', { name: 'Minutes of DSA on Today' })).toHaveValue(30)

    const devops = screen.getByRole('spinbutton', { name: 'Minutes of DevOps on Today' })
    await user.clear(devops)
    await user.type(devops, '70{Enter}')
    expect(screen.getByText('/ 160 min').parentElement).toHaveTextContent('100/ 160 min')
  })

  it('goes back a day to show what was logged then', async () => {
    const { user } = await renderLog()

    await user.click(screen.getByRole('button', { name: 'Previous day' }))

    expect(screen.getByText('Yesterday')).toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: 'Minutes of DSA on Yesterday' })).toHaveValue(45)
    expect(screen.getByText('OS + OOP')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next day' })).toBeEnabled()
  })
})
