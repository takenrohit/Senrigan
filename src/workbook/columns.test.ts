import { describe, expect, it } from 'vitest'
import { isList } from './columns.ts'

describe('isList', () => {
  it.each([
    'Linux (Ubuntu/WSL), Bash, Git and GitHub, TCP/IP, DNS, HTTP/HTTPS, ports, SSH',
    'Docker and Compose, container fundamentals, Go CLI development, GitHub Actions',
    'Prometheus; Grafana; Loki',
  ])('accepts %j', (text) => {
    expect(isList(text)).toBe(true)
  })

  it.each([
    'Bash, Git',
    'Need O(1) lookup, counting, grouping, duplicates, or a seen-before check.',
    'Map a value to its index or count, use sets for membership, build a canonical key to group items',
    'Survey, plus screenshots of Google Maps vs. ground reality on 3-4 streets',
  ])('rejects %j', (text) => {
    expect(isList(text)).toBe(false)
  })
})
