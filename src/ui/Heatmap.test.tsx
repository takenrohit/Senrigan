import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { relativeLevels } from '../data/activity.ts'
import type { ISODate } from '../lib/dates.ts'
import { Heatmap } from './Heatmap.tsx'

const values: Record<ISODate, number> = { '2026-12-17': 3, '2026-12-18': 1 }

function renderHeatmap() {
  render(
    <Heatmap
      end="2026-12-19"
      value={(date) => values[date] ?? 0}
      level={relativeLevels(Object.values(values))}
      describe={(amount) => (amount ? `${amount} done` : 'Nothing')}
      label="Tasks done per day"
    />,
  )
}

describe('Heatmap', () => {
  it('labels every day and shades it by its level', () => {
    renderHeatmap()

    expect(screen.getByRole('grid', { name: 'Tasks done per day' })).toBeInTheDocument()
    const busy = screen.getByLabelText(/^3 done/)
    expect(busy).toHaveAttribute('data-level', '3')
    expect(screen.getByLabelText(/^1 done/)).toHaveAttribute('data-level', '1')
  })

  it('ends on today and hides the rest of the week', () => {
    renderHeatmap()

    const cells = [...document.querySelectorAll<HTMLElement>('td[data-date]')]
    const today = cells.find((cell) => cell.dataset.date === '2026-12-19')
    expect(today).toHaveAttribute('data-today')
    expect(cells.find((cell) => cell.dataset.date === '2026-12-20')).toHaveAttribute('data-future')
  })

  it('moves between days with the arrow keys', async () => {
    const user = userEvent.setup()
    renderHeatmap()

    await user.tab()
    expect(document.activeElement).toHaveAttribute('data-date', '2026-12-19')

    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(document.activeElement).toHaveAttribute('data-date', '2026-12-17')

    await user.keyboard('{ArrowLeft}')
    expect(document.activeElement).toHaveAttribute('data-date', '2026-12-10')

    await user.keyboard('{End}')
    expect(document.activeElement).toHaveAttribute('data-date', '2026-12-19')

    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toHaveAttribute('data-date', '2026-12-19')
  })
})
