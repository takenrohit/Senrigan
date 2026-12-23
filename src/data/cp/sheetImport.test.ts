import { describe, expect, it } from 'vitest'
import { buildWorkbook, excelDate } from '../../test/workbooks.ts'
import { readWorkbook } from '../../workbook/read.ts'
import type { CpList, ListItem, Solve } from './cpApi.ts'
import { findProblems, nameFromFile, planImport, type ExistingCp } from './sheetImport.ts'

const lc = (slug: string) => `https://leetcode.com/problems/${slug}/`

/** Shaped like a DSA tracker: a formula dashboard, then a question bank. */
const tracker = buildWorkbook([
  {
    name: 'Dashboard',
    rows: [
      ['C++ DSA MASTER TRACKER'],
      [],
      ['Topic', 'Total', 'Solved'],
      ['01. Basics', 2, 0],
      ['02. Arrays', 3, 1],
    ],
  },
  {
    name: 'Question Bank',
    rows: [
      [
        'ID',
        'Topic',
        'Subtopic',
        'Question / Concept',
        'Difficulty',
        'Pattern',
        'Platform',
        'Status',
        'Date Solved',
        'Problem Link',
        'Notes',
      ],
      [
        'DSA-001',
        '01. Basics',
        'Complexity',
        'Time and Space Complexity',
        'Easy',
        'Analyze snippets',
        'Concept',
        'Not Started',
        null,
        null,
        null,
      ],
      [
        'DSA-002',
        '01. Basics',
        'Sorting',
        'Relative Sort Array',
        'Easy',
        'Counting',
        'LeetCode',
        'Solved',
        excelDate('2026-12-01'),
        lc('relative-sort-array'),
        null,
      ],
      [
        'DSA-003',
        '02. Arrays',
        'Arrays',
        'Two Sum',
        'Easy',
        'Hash map',
        'LeetCode',
        'Revise',
        null,
        lc('two-sum'),
        'Redo it',
      ],
      [
        'DSA-004',
        '02. Arrays',
        'Arrays',
        'Maximum Subarray',
        'Medium',
        "Kadane's algorithm",
        'LeetCode',
        'Solved',
        null,
        lc('maximum-subarray'),
        null,
      ],
      [
        'DSA-005',
        '02. Arrays',
        'Prefix sums',
        'Watermelon',
        'Easy',
        'Counting',
        'Codeforces',
        'Attempted',
        null,
        'https://codeforces.com/problemset/problem/4/A',
        null,
      ],
      // The same problem again, under another topic.
      [
        'DSA-006',
        '03. Recursion',
        'Recursion',
        'Pow(x, n)',
        'Medium',
        'Fast power',
        'LeetCode',
        'Not Started',
        null,
        lc('powx-n'),
        null,
      ],
      [
        'DSA-007',
        '04. Math',
        'Number theory',
        'Pow(x, n)',
        'Medium',
        'Fast power',
        'LeetCode',
        'Not Started',
        null,
        lc('powx-n'),
        null,
      ],
    ],
  },
])

const empty: ExistingCp = { lists: [], items: [], solves: {} }
const read = (file: ArrayBuffer, name = 'DSA_Master_Tracker (1).xlsx') =>
  findProblems(readWorkbook(file, name))

describe('findProblems', () => {
  it('finds each row’s problem, and leaves out sheets and rows without links', () => {
    const found = read(tracker)

    expect(found.ignored).toEqual(['Dashboard'])
    expect(found.sheets.map((sheet) => sheet.name)).toEqual(['Question Bank'])
    const [bank] = found.sheets
    expect(bank?.problems.map(({ platform, slug }) => `${platform}:${slug}`)).toEqual([
      'leetcode:relative-sort-array',
      'leetcode:two-sum',
      'leetcode:maximum-subarray',
      'codeforces:4-A',
      'leetcode:powx-n',
      'leetcode:powx-n',
    ])
    expect(bank?.problems[0]).toMatchObject({ row: 3, title: 'Relative Sort Array' })
    expect(bank?.unlinked).toEqual([{ row: 2, title: 'Time and Space Complexity' }])
  })

  it('offers the columns that can name lists or topics, and suggests some', () => {
    const found = read(tracker)
    // Platform is the same on every linked row, and Notes are notes.
    expect(found.columns).toEqual(['Topic', 'Subtopic', 'Difficulty', 'Pattern'])
    expect(found.suggested).toEqual({
      groupBy: 'Topic',
      topicFrom: 'Subtopic',
      remarksFrom: 'Notes',
    })
  })

  it('offers free-text columns for remarks, and suggests only one the sheet calls notes', () => {
    const found = read(tracker)
    expect(found.remarkColumns).toEqual(['Notes'])
    expect(found.sheets[0]?.problems.find((p) => p.slug === 'two-sum')?.texts).toEqual({
      Notes: 'Redo it',
    })

    const described = buildWorkbook([
      {
        name: 'Sheet1',
        rows: [
          ['Problem', 'What to learn', 'Link'],
          ['Two Sum', 'Return indices of two values summing to target', lc('two-sum')],
          ['LRU Cache', 'Hash map plus a doubly linked list', lc('lru-cache')],
        ],
      },
    ])
    const offered = read(described)
    expect(offered.remarkColumns).toEqual(['What to learn'])
    // It might be the sheet author's words rather than the user's, so it's offered, not chosen.
    expect(offered.suggested.remarksFrom).toBeNull()
  })

  it('reads each problem’s difficulty from the difficulty column', () => {
    const found = read(tracker)
    expect(found.difficultyColumns).toEqual(['Difficulty'])
    expect(found.sheets[0]?.problems.map((problem) => problem.difficulty)).toEqual([
      'Easy',
      'Easy',
      'Medium',
      'Easy',
      'Medium',
      'Medium',
    ])
  })

  it('ignores a level column that isn’t only Easy, Medium and Hard', () => {
    const file = buildWorkbook([
      {
        name: 'Sheet1',
        rows: [
          ['Problem', 'Level', 'Link'],
          ['Two Sum', 'easy', lc('two-sum')],
          ['LRU Cache', 'Tricky', lc('lru-cache')],
        ],
      },
    ])
    const found = read(file)
    expect(found.difficultyColumns).toEqual([])
    expect(found.sheets[0]?.problems.map((problem) => problem.difficulty)).toEqual([null, null])
  })

  it('reads solved rows from the status and the date solved', () => {
    const [bank] = read(tracker).sheets
    expect(bank?.problems.map((problem) => problem.solved)).toEqual([
      { on: '2026-12-01' },
      // "Revise" and "Attempted" aren't solved.
      null,
      { on: null },
      null,
      null,
      null,
    ])
  })

  it('reads links from hyperlinked names when there’s no link column', () => {
    const file = buildWorkbook([
      {
        name: 'Sheet1',
        rows: [
          ['Problem', 'Done'],
          [{ t: 's', v: 'Two Sum', l: { Target: lc('two-sum') } }, true],
          [{ t: 's', v: 'Course Schedule', l: { Target: lc('course-schedule') } }, false],
        ],
      },
    ])
    const found = read(file, 'graphs.xlsx')

    expect(found.difficultyColumns).toEqual([])
    expect(found.sheets[0]?.problems).toEqual([
      expect.objectContaining({ slug: 'two-sum', title: 'Two Sum', solved: { on: null } }),
      expect.objectContaining({ slug: 'course-schedule', solved: null }),
    ])
    expect(found.suggested).toEqual({ groupBy: null, topicFrom: null, remarksFrom: null })
  })

  it('finds nothing in a workbook without problem links', () => {
    const file = buildWorkbook([
      {
        name: 'Tasks',
        rows: [
          ['Task', 'Done'],
          ['Read', true],
        ],
      },
    ])
    const found = read(file)
    expect(found.sheets).toEqual([])
    expect(found.ignored).toEqual(['Tasks'])
  })
})

describe('planImport', () => {
  const now = new Date('2026-12-20T09:00:00Z')

  it('makes a list for each topic, in sheet order, with each problem’s subtopic and difficulty', () => {
    const plan = planImport(
      read(tracker),
      { groupBy: 'Topic', topicFrom: 'Subtopic', remarksFrom: null },
      empty,
      now,
    )

    expect(plan.lists.map((list) => [list.title, list.items.map((item) => item.slug)])).toEqual([
      ['01. Basics', ['relative-sort-array']],
      ['02. Arrays', ['two-sum', 'maximum-subarray', '4-A']],
      ['03. Recursion', ['powx-n']],
      ['04. Math', ['powx-n']],
    ])
    expect(plan.lists[1]?.items[2]).toEqual({
      platform: 'codeforces',
      slug: '4-A',
      topic: 'Prefix sums',
      difficulty: 'Easy',
      remarks: '',
    })
  })

  it('puts everything in one list named after the file, once per problem', () => {
    const plan = planImport(
      read(tracker),
      { groupBy: null, topicFrom: null, remarksFrom: null },
      empty,
      now,
    )

    expect(plan.lists).toHaveLength(1)
    expect(plan.lists[0]?.title).toBe('DSA Master Tracker')
    expect(plan.lists[0]?.items.map((item) => item.slug)).toEqual([
      'relative-sort-array',
      'two-sum',
      'maximum-subarray',
      '4-A',
      'powx-n',
    ])
    expect(plan.lists[0]?.items.every((item) => item.topic === null)).toBe(true)
  })

  it('ticks off solved problems, on the day the sheet gives', () => {
    const plan = planImport(
      read(tracker),
      { groupBy: 'Topic', topicFrom: null, remarksFrom: null },
      empty,
      now,
    )

    expect(plan.solves).toEqual([
      {
        platform: 'leetcode',
        slug: 'relative-sort-array',
        solvedAt: new Date(2026, 11, 1, 12).toISOString(),
      },
      { platform: 'leetcode', slug: 'maximum-subarray', solvedAt: now.toISOString() },
    ])
  })

  it('adds only what’s new to lists the account already has', () => {
    const arrays: CpList = { id: 'arrays', title: '02. ARRAYS', position: 0 }
    const listed: ListItem = {
      id: 'i1',
      listId: 'arrays',
      platform: 'leetcode',
      slug: 'two-sum',
      topic: null,
      difficulty: null,
      remarks: '',
      position: 0,
    }
    const solved: Solve = {
      platform: 'leetcode',
      slug: 'maximum-subarray',
      solvedAt: '2026-11-01T00:00:00Z',
      source: 'sync',
    }
    const plan = planImport(
      read(tracker),
      { groupBy: 'Topic', topicFrom: null, remarksFrom: null },
      { lists: [arrays], items: [listed], solves: { 'leetcode:maximum-subarray': solved } },
      now,
    )

    const toArrays = plan.lists.find((list) => list.existingId === 'arrays')
    expect(toArrays?.items.map((item) => item.slug)).toEqual(['maximum-subarray', '4-A'])
    expect(toArrays?.alreadyListed).toBe(1)
    expect(plan.solves.map((solve) => solve.slug)).toEqual(['relative-sort-array'])
  })

  it('gives new problems the chosen column’s remarks', () => {
    const plan = planImport(
      read(tracker),
      { groupBy: 'Topic', topicFrom: null, remarksFrom: 'Notes' },
      empty,
      now,
    )
    const items = plan.lists.flatMap((list) => list.items)
    expect(items.find((item) => item.slug === 'two-sum')?.remarks).toBe('Redo it')
    expect(items.filter((item) => item.remarks === '')).toHaveLength(items.length - 1)
  })

  it('adds remarks to a listed problem only if it has none', () => {
    const arrays: CpList = { id: 'arrays', title: '02. Arrays', position: 0 }
    const twoSum = (remarks: string): ListItem => ({
      id: 'i1',
      listId: 'arrays',
      platform: 'leetcode',
      slug: 'two-sum',
      topic: null,
      difficulty: null,
      remarks,
      position: 0,
    })
    const choices = { groupBy: 'Topic', topicFrom: null, remarksFrom: 'Notes' }
    const toArrays = (remarks: string) =>
      planImport(
        read(tracker),
        choices,
        { lists: [arrays], items: [twoSum(remarks)], solves: {} },
        now,
      ).lists.find((list) => list.existingId === 'arrays')

    expect(toArrays('')?.remarksFor).toEqual([
      { platform: 'leetcode', slug: 'two-sum', remarks: 'Redo it' },
    ])
    expect(toArrays('My own notes')?.remarksFor).toEqual([])
    expect(toArrays('')?.items.map((item) => item.slug)).not.toContain('two-sum')
  })
})

describe('nameFromFile', () => {
  it('tidies a downloaded file’s name', () => {
    expect(nameFromFile('DSA_Master_Tracker (1).xlsx')).toBe('DSA Master Tracker')
    expect(nameFromFile('blind75.csv')).toBe('blind75')
    expect(nameFromFile('.xlsx')).toBe('Imported problems')
  })
})
