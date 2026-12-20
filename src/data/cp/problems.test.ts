import { describe, expect, it } from 'vitest'
import { fallbackTitle, parseProblemLink, problemUrl, profileUrl } from './problems.ts'

describe('parseProblemLink', () => {
  it.each([
    ['https://leetcode.com/problems/two-sum/', 'leetcode', 'two-sum'],
    [
      'https://leetcode.com/problems/Two-Sum/description/?envType=study-plan',
      'leetcode',
      'two-sum',
    ],
    ['leetcode.com/problems/lru-cache', 'leetcode', 'lru-cache'],
    ['https://leetcode.cn/problems/two-sum/', 'leetcode', 'two-sum'],
    [
      'https://leetcode.com/contest/weekly-contest-400/problems/minimum-chairs/',
      'leetcode',
      'minimum-chairs',
    ],
    ['https://codeforces.com/problemset/problem/1950/a', 'codeforces', '1950-A'],
    ['https://codeforces.com/contest/1950/problem/B1', 'codeforces', '1950-B1'],
    ['https://m1.codeforces.com/contest/4/problem/A', 'codeforces', '4-A'],
    ['https://www.codechef.com/problems/flow001', 'codechef', 'FLOW001'],
    ['https://www.codechef.com/START100A/problems/WATERCOOLER1', 'codechef', 'WATERCOOLER1'],
  ])('%s', (link, platform, slug) => {
    expect(parseProblemLink(link)).toEqual({ platform, slug })
  })

  it.each([
    '',
    'two sum',
    'two-sum',
    'https://leetcode.com/problemset/',
    'https://leetcode.com/u/someone/',
    'https://codeforces.com/contest/1950',
    'https://codeforces.com/problemset/problem/abc/A',
    'https://example.com/problems/two-sum/',
    'https://leetcode.com.evil.example/problems/two-sum/',
  ])('ignores %j', (text) => {
    expect(parseProblemLink(text)).toBeNull()
  })
})

describe('links back to the platforms', () => {
  it('builds each platform’s problem address', () => {
    expect(problemUrl({ platform: 'leetcode', slug: 'two-sum' })).toBe(
      'https://leetcode.com/problems/two-sum/',
    )
    expect(problemUrl({ platform: 'codeforces', slug: '1950-B1' })).toBe(
      'https://codeforces.com/problemset/problem/1950/B1',
    )
    expect(problemUrl({ platform: 'codechef', slug: 'FLOW001' })).toBe(
      'https://www.codechef.com/problems/FLOW001',
    )
  })

  it('builds profile addresses', () => {
    expect(profileUrl('leetcode', 'rohit_k')).toBe('https://leetcode.com/u/rohit_k/')
    expect(profileUrl('codeforces', 'tourist')).toBe('https://codeforces.com/profile/tourist')
    expect(profileUrl('codechef', 'gennady.korotkevich')).toBe(
      'https://www.codechef.com/users/gennady.korotkevich',
    )
  })
})

describe('fallbackTitle', () => {
  it('turns a slug into something readable', () => {
    expect(fallbackTitle({ platform: 'leetcode', slug: 'longest-common-subsequence' })).toBe(
      'Longest Common Subsequence',
    )
    expect(fallbackTitle({ platform: 'codeforces', slug: '1950-A' })).toBe('1950A')
    expect(fallbackTitle({ platform: 'codechef', slug: 'FLOW001' })).toBe('FLOW001')
  })
})
