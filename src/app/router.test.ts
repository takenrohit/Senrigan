import { describe, expect, it } from 'vitest'
import { hrefFor, parseHash } from './router.ts'

describe('parseHash', () => {
  it('reads the route and query', () => {
    const location = parseHash('#/tasks?goal=g1')
    expect(location.route).toBe('tasks')
    expect(location.params.get('goal')).toBe('g1')
  })

  it('falls back to the overview for unknown or empty hashes', () => {
    expect(parseHash('').route).toBe('overview')
    expect(parseHash('#/nope').route).toBe('overview')
  })
})

describe('hrefFor', () => {
  it('round-trips through parseHash', () => {
    const href = hrefFor('goals', { focus: 'phase 1' })
    expect(href).toBe('#/goals?focus=phase+1')
    expect(parseHash(href).params.get('focus')).toBe('phase 1')
  })

  it('omits the query when there are no params', () => {
    expect(hrefFor('import')).toBe('#/import')
  })
})
