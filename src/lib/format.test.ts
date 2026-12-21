import { describe, expect, it } from 'vitest'
import { formatAgo, formatMinutes, joinList, plural, truncate } from './format.ts'

describe('format', () => {
  it('pluralises', () => {
    expect(plural(1, 'task')).toBe('1 task')
    expect(plural(0, 'goal')).toBe('0 goals')
    expect(plural(2, 'entry', 'entries')).toBe('2 entries')
  })

  it('joins lists the way a sentence would', () => {
    expect(joinList([])).toBe('')
    expect(joinList(['a'])).toBe('a')
    expect(joinList(['a', 'b'])).toBe('a and b')
    expect(joinList(['a', 'b', 'c'])).toBe('a, b and c')
  })

  it('formats minutes', () => {
    expect(formatMinutes(45)).toBe('45 min')
    expect(formatMinutes(120)).toBe('2 h')
    expect(formatMinutes(95)).toBe('1 h 35 min')
  })

  it('says how long ago something happened', () => {
    const now = new Date('2026-12-20T12:00:00Z')
    const ago = (minutes: number) => new Date(+now - minutes * 60_000).toISOString()

    expect(formatAgo(ago(0.5), now)).toBe('just now')
    expect(formatAgo(ago(12), now)).toBe('12 minutes ago')
    expect(formatAgo(ago(3 * 60 + 20), now)).toBe('3 hours ago')
    expect(formatAgo(ago(30 * 60), now)).toBe('yesterday')
  })

  it('truncates long text', () => {
    expect(truncate('Bash scripting', 40)).toBe('Bash scripting')
    expect(truncate('Kubernetes deployment automation', 12)).toBe('Kubernetes…')
  })
})
