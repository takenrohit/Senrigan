import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ProgressRing } from './ProgressRing.tsx'
import { RollingNumber } from './RollingNumber.tsx'

function digitColumns(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>('[style*="--digit"]')].map((strip) =>
    strip.style.getPropertyValue('--digit'),
  )
}

describe('RollingNumber', () => {
  it('reads as the plain number and rolls each digit', () => {
    const { container, rerender } = render(<RollingNumber value={9} />)
    expect(screen.getByText('9', { selector: '.sr-only' })).toBeInTheDocument()
    expect(digitColumns(container)).toEqual(['9'])

    rerender(<RollingNumber value={10} />)
    expect(digitColumns(container)).toEqual(['1', '0'])
  })

  it('keeps separators and suffixes as static characters', () => {
    const { container } = render(<RollingNumber value={0.42} format={{ style: 'percent' }} />)
    expect(digitColumns(container)).toEqual(['4', '2'])
    expect(container.querySelector('[data-char]')?.getAttribute('data-char')).toBe('%')
  })

  it('has the number, and only the number, as its text', () => {
    const { container } = render(<RollingNumber value={1234} />)
    expect(container.textContent).toBe((1234).toLocaleString())
  })
})

describe('ProgressRing', () => {
  it('describes its value', () => {
    render(<ProgressRing value={0.3} />)
    expect(screen.getByRole('img', { name: '30% done' })).toBeInTheDocument()
  })

  it('clamps out-of-range values', () => {
    render(<ProgressRing value={1.4} label="Phase 1" />)
    const arc = screen.getByRole('img', { name: 'Phase 1' }).querySelector('[data-full]')
    expect(arc).not.toBeNull()
  })
})
