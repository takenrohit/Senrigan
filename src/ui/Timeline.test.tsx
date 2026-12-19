import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { formatDay } from '../lib/format.ts'
import { Timeline } from './Timeline.tsx'

const points = [
  { date: '2026-12-17', value: 30 },
  { date: '2026-12-18', value: 0 },
  { date: '2026-12-19', value: 95 },
]

function renderTimeline() {
  render(
    <Timeline
      points={points}
      label="Minutes logged per day"
      formatValue={(value) => `${value} min`}
      axis={{ max: () => 120, format: String }}
      target={60}
      details={({ date }) => <span>Context for {date}</span>}
    />,
  )
}

describe('Timeline', () => {
  it('is a range over the days, ending on the latest', () => {
    renderTimeline()

    const scrubber = screen.getByRole('slider', { name: 'Minutes logged per day' })
    expect(scrubber).toHaveAttribute('max', '2')
    expect(scrubber).toHaveValue('2')
    expect(scrubber).toHaveAttribute('aria-valuetext', `95 min on ${formatDay('2026-12-19')}`)
  })

  it('reads out each day and shows its details while scrubbing', async () => {
    const user = userEvent.setup()
    renderTimeline()

    await user.tab()
    expect(screen.getByText('Context for 2026-12-19')).toBeInTheDocument()

    // Browsers move a range input with the arrow keys; jsdom doesn't, so set it directly.
    const scrubber = screen.getByRole('slider')
    fireEvent.change(scrubber, { target: { value: '0' } })
    expect(scrubber).toHaveAttribute('aria-valuetext', `30 min on ${formatDay('2026-12-17')}`)
    expect(screen.getByText('Context for 2026-12-17')).toBeInTheDocument()

    await user.tab()
    expect(screen.queryByText(/Context for/)).not.toBeInTheDocument()
  })
})
