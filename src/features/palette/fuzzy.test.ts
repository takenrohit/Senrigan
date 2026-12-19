import { describe, expect, it } from 'vitest'
import { fuzzyMatch } from './fuzzy.ts'

const score = (query: string, text: string) => fuzzyMatch(query, text)?.score ?? -Infinity

describe('fuzzyMatch', () => {
  it('matches everything for an empty query', () => {
    expect(fuzzyMatch('  ', 'Bash scripting')).toEqual({ score: 0, indices: [] })
  })

  it('finds substrings, ignoring case', () => {
    expect(fuzzyMatch('BASH', 'Bash scripting')?.indices).toEqual([0, 1, 2, 3])
  })

  it('finds letters in order, preferring the starts of words', () => {
    expect(fuzzyMatch('gf', 'Go fundamentals')?.indices).toEqual([0, 3])
    expect(fuzzyMatch('ghw', 'Git and GitHub workflow')?.indices).toEqual([0, 11, 15])
  })

  it('needs every word of the query, in any order', () => {
    expect(fuzzyMatch('compose docker', 'Docker and Docker Compose')).not.toBeNull()
    expect(fuzzyMatch('docker helm', 'Docker and Docker Compose')).toBeNull()
  })

  it('returns null when letters are missing', () => {
    expect(fuzzyMatch('xyz', 'Kubernetes')).toBeNull()
  })

  it('ranks whole words and word starts above scattered letters', () => {
    expect(score('helm', 'Helm')).toBeGreaterThan(score('helm', 'The overwhelming backlog'))
    expect(score('ops', 'DevOps')).toBeLessThan(score('ops', 'Ops review'))
    expect(score('k8', 'Kubernetes 8')).toBeGreaterThan(score('k8', 'kick 8 balls into the net'))
  })

  it('lets later words match letters the earlier words did not use', () => {
    expect(score('go to g', 'Go to Goals')).toBeGreaterThan(score('go to g', 'Go to Tasks'))
    expect(fuzzyMatch('go to g', 'Go to Goals')?.indices).toEqual([0, 1, 3, 4, 6])
  })

  it('prefers shorter titles on ties', () => {
    expect(score('git', 'Git')).toBeGreaterThan(score('git', 'Git and GitHub workflow'))
  })
})
