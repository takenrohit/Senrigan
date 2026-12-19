import { describe, expect, it } from 'vitest'
import { buildWorkbook, excelDate, percent, type FixtureSheet } from '../test/workbooks.ts'
import { analyzeWorkbook, type SheetAnalysis } from './analyze.ts'
import { defaultKinds, extract } from './extract.ts'
import { readWorkbook } from './read.ts'

function analyze(sheets: FixtureSheet[]) {
  return analyzeWorkbook(readWorkbook(buildWorkbook(sheets), 'fixture.xlsx'))
}

function roles(sheet: SheetAnalysis | undefined) {
  return Object.fromEntries(sheet?.columns.map((column) => [column.header, column.role]) ?? [])
}

/** The same shape as a personal roadmap tracker: phases, a checklist, a daily log. */
const roadmapTracker: FixtureSheet[] = [
  {
    name: 'Roadmap',
    rows: [
      ['Phase', 'Topic', 'Window', 'Status', 'Progress', 'Project', 'Focus', 'Done when'],
      [
        'Phase 1',
        'Linux and networking',
        'Dec 17–31, 2026',
        'In progress',
        percent(0),
        'NodeSentry',
        'Linux, Bash, Git, DNS',
        'Health reports work',
      ],
      [
        'Phase 2',
        'Containers and CI/CD',
        'Jan 2027',
        'Not started',
        percent(0),
        '—',
        'Docker, Compose, GitHub Actions',
        'Deploys are verified',
      ],
      [
        'Phase 3',
        'Kubernetes',
        'Feb 2027 onwards',
        'Not started',
        percent(0),
        'ManifestGuard',
        'Pods, Services, Helm',
        'App runs on a cluster',
      ],
    ],
  },
  {
    name: 'Daily Log',
    rows: [
      [
        'Date',
        'Day',
        'DSA (60)',
        'DevOps (100)',
        'Revision (20)',
        'Total (180)',
        'Parallel study',
        'Notes',
      ],
      [excelDate('2026-12-17'), 1, 45, 90, null, null, 'CP Math + DBMS', null],
      [excelDate('2026-12-18'), 2, null, 120, 20, null, 'OS + OOP', 'Long day'],
      [excelDate('2026-12-19'), 3, null, null, null, null, 'Computer Networks', null],
    ],
  },
  {
    name: 'Checklist',
    rows: [
      ['Track', 'Item', 'Kind', 'Done'],
      ['Phase 1', 'Bash scripting', 'Learn', true],
      ['Phase 1', 'NodeSentry: disk checks', 'Build', false],
      ['Phase 2', 'Docker and Compose', 'Learn', false],
      ['Phase 3', 'Helm', 'Learn', false],
      ['Reading', 'Designing Data-Intensive Applications', 'Learn', false],
      ['Reading', 'Site Reliability Engineering', 'Learn', false],
    ],
  },
  {
    name: 'Rotation',
    rows: [
      ['Day', 'Parallel study'],
      ['Monday', 'CP Math + DBMS'],
      ['Tuesday', 'CP Math + OS'],
      ['Wednesday', 'Computer Networks'],
      ['Thursday', 'CP Math + DBMS'],
      ['Friday', 'OS + OOP'],
      ['Saturday', 'CP Math + revision'],
      ['Sunday', 'Weekly review'],
    ],
  },
  { name: 'Open Source', rows: [['Date', 'Org', 'Issue or PR', 'What I did', 'Status', 'Notes']] },
  {
    name: 'Dropdown options',
    rows: [
      ['Not started', 'Planned'],
      ['Done', 'Merged'],
    ],
    hidden: true,
  },
]

describe('analyzeWorkbook', () => {
  const analysis = analyze(roadmapTracker)
  const sheet = (name: string) => analysis.sheets.find((candidate) => candidate.name === name)

  it('classifies every sheet', () => {
    expect(analysis.sheets.map(({ name, kind }) => [name, kind])).toEqual([
      ['Roadmap', 'goals'],
      ['Daily Log', 'log'],
      ['Checklist', 'tasks'],
      ['Rotation', 'reference'],
      ['Open Source', 'empty'],
      ['Dropdown options', 'hidden'],
    ])
  })

  it('links the checklist to the roadmap through the phase names', () => {
    expect(sheet('Checklist')?.linkedTo).toBe('Roadmap')
    expect(sheet('Roadmap')?.linkedTo).toBe('Checklist')
    expect(sheet('Roadmap')?.reason).toBe(
      '“Phase” matches “Track” in Checklist, so each row is a goal.',
    )
  })

  it('gives roadmap columns goal roles', () => {
    expect(roles(sheet('Roadmap'))).toEqual({
      Phase: 'key',
      Topic: 'title',
      Window: 'window',
      Status: 'status',
      Progress: 'progress',
      Project: 'detail',
      Focus: 'list',
      'Done when': 'outcome',
    })
  })

  it('gives checklist columns task roles', () => {
    expect(roles(sheet('Checklist'))).toEqual({
      Track: 'group',
      Item: 'title',
      Kind: 'tag',
      Done: 'done',
    })
    expect(sheet('Checklist')?.reason).toBe(
      'Each row is a task named in “Item”, grouped by “Track”, ticked off in “Done”.',
    )
  })

  it('reads the daily log as time tracks with targets', () => {
    const log = sheet('Daily Log')
    expect(roles(log)).toEqual({
      Date: 'date',
      Day: 'index',
      'DSA (60)': 'metric',
      'DevOps (100)': 'metric',
      'Revision (20)': 'metric',
      'Total (180)': 'total',
      'Parallel study': 'detail',
      Notes: 'notes',
    })
    expect(log?.columns.find((column) => column.label === 'DSA')?.target).toBe(60)
    expect(log?.reason).toBe('One row per day, logging time for DSA, DevOps and Revision.')
  })

  it('offers sensible choices per sheet', () => {
    expect(sheet('Checklist')?.options).toEqual(['tasks', 'goals', 'skip'])
    expect(sheet('Daily Log')?.options).toEqual(['log', 'skip'])
    expect(sheet('Open Source')?.options).toEqual([])
    expect(defaultKinds(analysis)).toEqual({
      Roadmap: 'goals',
      'Daily Log': 'log',
      Checklist: 'tasks',
      Rotation: 'skip',
      'Open Source': 'skip',
      'Dropdown options': 'skip',
    })
  })
})

describe('extract', () => {
  const analysis = analyze(roadmapTracker)
  const result = extract(analysis)

  it('creates goals from the roadmap, then from unmatched tracks', () => {
    expect(result.goals.map(({ code, title }) => [code, title])).toEqual([
      ['Phase 1', 'Linux and networking'],
      ['Phase 2', 'Containers and CI/CD'],
      ['Phase 3', 'Kubernetes'],
      [null, 'Reading'],
    ])
  })

  it('keeps windows, outcomes and the remaining columns on goals', () => {
    const [first, second, third] = result.goals
    expect(first?.window).toEqual({
      start: '2026-12-17',
      end: '2026-12-31',
      label: 'Dec 17–31, 2026',
    })
    expect(third?.window).toEqual({ start: '2027-02-01', end: null, label: 'Feb 2027 onwards' })
    expect(first?.outcome).toBe('Health reports work')
    expect(first?.details).toEqual([
      { label: 'Project', value: 'NodeSentry' },
      { label: 'Focus', value: 'Linux, Bash, Git, DNS' },
    ])
    expect(second?.details).toEqual([{ label: 'Focus', value: 'Docker, Compose, GitHub Actions' }])
  })

  it('creates tasks under the right goals, with done state and tags', () => {
    expect(result.tasks).toHaveLength(6)
    expect(result.tasks[0]).toEqual({
      goalKey: 'phase 1',
      title: 'Bash scripting',
      tags: ['Learn'],
      notes: null,
      due: null,
      done: true,
      completedOn: null,
      details: [],
      source: { sheet: 'Checklist', row: 2 },
    })
    expect(result.tasks.filter((task) => task.goalKey === 'reading')).toHaveLength(2)
  })

  it('does not split goal lists into tasks when the goal already has tasks', () => {
    expect(result.tasks.some((task) => task.title === 'Compose')).toBe(false)
  })

  it('turns the daily log into tracks, minutes and day notes', () => {
    expect(result.tracks).toEqual([
      { key: 'dsa', name: 'DSA', dailyTarget: 60 },
      { key: 'devops', name: 'DevOps', dailyTarget: 100 },
      { key: 'revision', name: 'Revision', dailyTarget: 20 },
    ])
    expect(result.entries).toEqual([
      { trackKey: 'dsa', date: '2026-12-17', minutes: 45 },
      { trackKey: 'devops', date: '2026-12-17', minutes: 90 },
      { trackKey: 'devops', date: '2026-12-18', minutes: 120 },
      { trackKey: 'revision', date: '2026-12-18', minutes: 20 },
    ])
    expect(result.notes).toContainEqual({ date: '2026-12-18', label: 'Notes', value: 'Long day' })
    expect(result.notes.filter((note) => note.label === 'Parallel study')).toHaveLength(3)
  })

  it('reports what each sheet produced', () => {
    expect(result.yields).toEqual({
      Roadmap: { goals: 3, tasks: 0, tracks: 0, days: 0 },
      Checklist: { goals: 1, tasks: 6, tracks: 0, days: 0 },
      'Daily Log': { goals: 0, tasks: 0, tracks: 3, days: 3 },
    })
  })

  it('falls back to plain goals when the roadmap is skipped', () => {
    const skipped = extract(analysis, { ...defaultKinds(analysis), Roadmap: 'skip' })
    expect(skipped.goals.map((goal) => goal.title)).toEqual([
      'Phase 1',
      'Phase 2',
      'Phase 3',
      'Reading',
    ])
  })

  it('splits goal lists into tasks when nothing else lists the work', () => {
    const roadmapOnly = analyze(roadmapTracker.slice(0, 1))
    expect(roadmapOnly.sheets[0]?.kind).toBe('goals')

    const { tasks } = extract(roadmapOnly)
    expect(tasks.filter((task) => task.goalKey === 'phase 2').map((task) => task.title)).toEqual([
      'Docker',
      'Compose',
      'GitHub Actions',
    ])
    expect(tasks[0]?.due).toBe('2026-12-31')
    expect(tasks[0]?.tags).toEqual(['Focus'])
  })
})

describe('other layouts', () => {
  it('handles title rows, summaries under the table and sheets without groups', () => {
    const analysis = analyze([
      {
        name: 'Synopsis Changes',
        rows: [
          ['Synopsis change tracker'],
          ['Edit the Status column. Counts update automatically.'],
          ['#', 'Section', 'Change required', 'Priority', 'Status', 'Owner / Notes'],
          [1, 'Introduction', 'Say near-real-time, not real-time', 'High', 'Not started', null],
          [2, 'Objectives', 'Add a measurable target', 'High', 'Done', 'Asha'],
          [3, 'Methodology', 'Describe the two-layer design', 'Medium', 'In progress', null],
          [],
          [null, 'Progress summary'],
          [null, 'Not started', 1],
          [null, 'Done', 1],
        ],
      },
    ])
    const [sheet] = analysis.sheets

    expect(sheet?.kind).toBe('tasks')
    expect(roles(sheet)).toMatchObject({
      '#': 'index',
      'Change required': 'title',
      Status: 'status',
    })

    const { goals, tasks } = extract(analysis)
    expect(goals.map((goal) => goal.title)).toEqual(['Synopsis Changes'])
    expect(tasks.map((task) => [task.title, task.done, task.tags])).toEqual([
      ['Say near-real-time, not real-time', false, ['High']],
      ['Add a measurable target', true, ['High']],
      ['Describe the two-layer design', false, ['Medium']],
    ])
    expect(tasks[1]?.notes).toBe('Asha')
    expect(tasks[0]?.details).toEqual([{ label: 'Section', value: 'Introduction' }])
  })

  it('treats a pattern list as goals for the problems that reference it', () => {
    const analysis = analyze([
      {
        name: 'Problems',
        rows: [
          ['#', 'Pattern', 'LC No.', 'Problem', 'Difficulty', 'Status', 'Date solved'],
          [1, 'Hashing', 1, 'Two Sum', 'Easy', 'Solved', excelDate('2026-10-06')],
          [2, 'Hashing', 49, 'Group Anagrams', 'Medium', 'Not started', null],
          [3, 'Two Pointers', 125, 'Valid Palindrome', 'Easy', 'Not started', null],
          [4, 'Two Pointers', 15, '3Sum', 'Medium', 'Not started', null],
        ],
      },
      {
        name: 'Patterns',
        rows: [
          ['Order', 'Pattern', 'Recognise it when...', 'Problems', '% done'],
          [1, 'Hashing', 'Need O(1) lookup, counting, grouping or duplicates.', 2, percent(0.5)],
          [2, 'Two Pointers', 'Sorted array, pair with a target, palindromes.', 2, percent(0)],
          [null, 'Total', null, 4, null],
        ],
      },
    ])

    expect(analysis.sheets.map((sheet) => sheet.kind)).toEqual(['tasks', 'goals'])
    expect(roles(analysis.sheets[1])).toEqual({
      Order: 'index',
      Pattern: 'title',
      'Recognise it when...': 'detail',
      Problems: 'detail',
      '% done': 'progress',
    })

    const { goals, tasks } = extract(analysis)
    expect(goals.map((goal) => [goal.code, goal.title])).toEqual([
      [null, 'Hashing'],
      [null, 'Two Pointers'],
    ])
    expect(tasks[0]).toMatchObject({ title: 'Two Sum', done: true, completedOn: '2026-10-06' })
    expect(tasks[0]?.details).toEqual([{ label: 'LC No.', value: '1' }])
    expect(tasks[0]?.tags).toEqual(['Easy'])
  })

  it('leaves comparison tables as reference but lets the user import them', () => {
    const analysis = analyze([
      {
        name: 'Gap Comparison',
        rows: [
          ['Dimension', 'Google Maps', 'Waze', 'Proposed system'],
          ['Spatial scale', 'City and national', 'City and national', 'One neighbourhood'],
          ['Data source', 'Phones', 'Phones and reports', 'Recorded video'],
        ],
      },
    ])
    const [sheet] = analysis.sheets

    expect(sheet?.kind).toBe('reference')
    expect(sheet?.options).toEqual(['tasks', 'goals', 'skip'])
    expect(extract(analysis).tasks).toHaveLength(0)
    expect(
      extract(analysis, { 'Gap Comparison': 'tasks' }).tasks.map((task) => task.title),
    ).toEqual(['Spatial scale', 'Data source'])
  })

  it('uses single-cell rows as sections when there is no grouping column', () => {
    const analysis = analyze([
      {
        name: 'Plan',
        rows: [
          ['Task', 'Done'],
          ['Week 1'],
          ['Set up the laptop', true],
          ['Read the handbook', false],
          ['Week 2'],
          ['Pair on a bug', false],
          ['Ship a small fix', false],
          ['Write notes', false],
        ],
      },
    ])

    const { goals, tasks } = extract(analysis)
    expect(goals.map((goal) => goal.title)).toEqual(['Week 1', 'Week 2'])
    expect(tasks.map((task) => task.goalKey)).toEqual([
      'week 1',
      'week 1',
      'week 2',
      'week 2',
      'week 2',
    ])
  })

  it('converts hours to minutes in time logs', () => {
    const analysis = analyze([
      {
        name: 'Log',
        rows: [
          ['Date', 'Study (2 h)', 'Exercise minutes'],
          [excelDate('2027-01-04'), 1.5, 30],
          [excelDate('2027-01-05'), 2, null],
        ],
      },
    ])

    const { tracks, entries } = extract(analysis)
    expect(tracks).toEqual([
      { key: 'study', name: 'Study', dailyTarget: 120 },
      { key: 'exercise minutes', name: 'Exercise minutes', dailyTarget: null },
    ])
    expect(entries).toEqual([
      { trackKey: 'study', date: '2027-01-04', minutes: 90 },
      { trackKey: 'exercise minutes', date: '2027-01-04', minutes: 30 },
      { trackKey: 'study', date: '2027-01-05', minutes: 120 },
    ])
  })
})
