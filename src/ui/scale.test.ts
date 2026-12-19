import { describe, expect, it } from 'vitest'
import { formatAxisMinutes, niceCeiling, niceMinutes, spreadIndexes } from './scale.ts'

describe('niceCeiling', () => {
  it.each([
    [0, 1],
    [1, 1],
    [3, 5],
    [7, 10],
    [18, 20],
    [21, 25],
    [240, 250],
    [251, 500],
    [0.3, 0.5],
  ])('%d -> %d', (value, expected) => {
    expect(niceCeiling(value)).toBe(expected)
  })
})

describe('niceMinutes', () => {
  it('rounds up to tidy hour marks', () => {
    expect([0, 25, 45, 100, 240, 259, 500, 2000].map(niceMinutes)).toEqual([
      30, 30, 60, 120, 240, 360, 600, 2160,
    ])
  })

  it('labels the axis briefly', () => {
    expect([0, 30, 60, 90, 240].map(formatAxisMinutes)).toEqual(['0', '30m', '1h', '1.5h', '4h'])
  })
})

describe('spreadIndexes', () => {
  it('spreads ticks across the range, including both ends', () => {
    expect(spreadIndexes(30, 5)).toEqual([0, 7, 15, 22, 29])
    expect(spreadIndexes(3, 5)).toEqual([0, 1, 2])
    expect(spreadIndexes(0, 5)).toEqual([])
  })
})
