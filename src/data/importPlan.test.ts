import { describe, expect, it } from 'vitest'
import { buildWorkbook, excelDate } from '../test/workbooks.ts'
import { analyzeWorkbook } from '../workbook/analyze.ts'
import { defaultKinds, extract } from '../workbook/extract.ts'
import { readWorkbook } from '../workbook/read.ts'
import { planImport, planRemoval, sheetSummary } from './importPlan.ts'
import { applyChange, emptyRecords } from './records.ts'
import type { Records, Task } from './types.ts'

function tracker({ bashDone = false, withDocker = true } = {}) {
  const items: (string | boolean)[][] = [
    ['Phase 1', 'Bash', bashDone],
    ['Phase 1', 'Git', false],
  ]
  if (withDocker) items.push(['Phase 2', 'Docker', false])

  return analyzeWorkbook(
    readWorkbook(
      buildWorkbook([
        {
          name: 'Roadmap',
          rows: [
            ['Phase', 'Topic', 'Window'],
            ['Phase 1', 'Basics', 'Jan 2027'],
            ['Phase 2', 'Containers', 'Feb 2027'],
          ],
        },
        { name: 'Checklist', rows: [['Track', 'Item', 'Done'], ...items] },
        {
          name: 'Log',
          rows: [
            ['Date', 'DSA (60)'],
            [excelDate('2027-01-04'), 30],
            [excelDate('2027-01-05'), 45],
          ],
        },
      ]),
      'tracker.xlsx',
    ),
  )
}

function ids() {
  let next = 0
  return () => `id-${++next}`
}

function importInto(records: Records, analysis = tracker(), createId = ids()) {
  const kinds = defaultKinds(analysis)
  const extraction = extract(analysis, kinds)
  const plan = planImport(
    analysis.fileName,
    sheetSummary(analysis, kinds, extraction),
    extraction,
    records,
    { now: new Date('2027-01-06T09:00:00Z'), createId },
  )
  return { plan, records: applyChange(records, plan.change) }
}

const values = <T>(items: Record<string, T>) => Object.values(items)
const byTitle = (records: Records, title: string) =>
  values(records.tasks).find((task) => task.title === title)

describe('planImport', () => {
  it('creates a source with its goals, tasks, tracks and minutes', () => {
    const { plan, records } = importInto(emptyRecords())

    expect(plan.replaced).toBe(false)
    expect(plan.source).toMatchObject({
      fileName: 'tracker.xlsx',
      importedAt: '2027-01-06T09:00:00.000Z',
    })
    expect(plan.source.sheets.map(({ name, kind, tasks }) => [name, kind, tasks])).toEqual([
      ['Roadmap', 'goals', 0],
      ['Checklist', 'tasks', 3],
      ['Log', 'log', 0],
    ])

    const goals = values(records.goals)
    expect(goals.map(({ code, title, order }) => [code, title, order])).toEqual([
      ['Phase 1', 'Basics', 0],
      ['Phase 2', 'Containers', 1],
    ])
    const phase1 = goals[0]!.id
    expect(
      values(records.tasks).map(({ title, goalId, order }) => [title, goalId === phase1, order]),
    ).toEqual([
      ['Bash', true, 0],
      ['Git', true, 1],
      ['Docker', false, 0],
    ])

    const [track] = values(records.tracks)
    expect(track).toMatchObject({ name: 'DSA', dailyTarget: 60 })
    expect(values(records.timeEntries)).toEqual([
      {
        id: `${track!.id}:2027-01-04`,
        trackId: track!.id,
        date: '2027-01-04',
        minutes: 30,
        sourceId: plan.source.id,
      },
      {
        id: `${track!.id}:2027-01-05`,
        trackId: track!.id,
        date: '2027-01-05',
        minutes: 45,
        sourceId: plan.source.id,
      },
    ])
  })

  it('updates a re-imported file in place and keeps progress made in Senrigan', () => {
    const first = importInto(emptyRecords())
    const bash = byTitle(first.records, 'Bash')!
    const [track] = values(first.records.tracks)
    const docker = byTitle(first.records, 'Docker')!

    const edited = applyChange(first.records, {
      put: {
        tasks: [
          { ...bash, done: true, completedOn: '2027-01-05' },
          { ...docker, id: 'mine', sourceId: null, title: 'My own task' },
        ],
        timeEntries: [
          {
            id: `${track!.id}:2027-01-05`,
            trackId: track!.id,
            date: '2027-01-05',
            minutes: 60,
            sourceId: null,
          },
        ],
      },
    })

    const second = importInto(edited, tracker({ withDocker: false }), ids())

    expect(second.plan.replaced).toBe(true)
    expect(second.plan.source.id).toBe(first.plan.source.id)
    expect(byTitle(second.records, 'Bash')).toMatchObject({
      id: bash.id,
      done: true,
      completedOn: '2027-01-05',
    })
    expect(byTitle(second.records, 'Docker')).toBeUndefined()
    expect(byTitle(second.records, 'My own task')?.goalId).toBe(docker.goalId)
    expect(second.records.timeEntries[`${track!.id}:2027-01-05`]?.minutes).toBe(60)
    expect(values(second.records.goals)).toHaveLength(2)
  })

  it('marks tasks done when the sheet says so', () => {
    const { records } = importInto(emptyRecords(), tracker({ bashDone: true }))
    expect(byTitle(records, 'Bash')?.done).toBe(true)
  })
})

describe('planRemoval', () => {
  it('removes what a file brought in and keeps tasks added by hand', () => {
    const { plan, records } = importInto(emptyRecords())
    const goalId = values(records.goals)[0]!.id
    const mine: Task = { ...byTitle(records, 'Git')!, id: 'mine', sourceId: null }
    const withMine = applyChange(records, { put: { tasks: [mine] } })

    const after = applyChange(withMine, planRemoval(plan.source.id, withMine))

    expect(after.sources).toEqual({})
    expect(after.goals).toEqual({})
    expect(after.tracks).toEqual({})
    expect(after.timeEntries).toEqual({})
    expect(after.dayNotes).toEqual({})
    expect(values(after.tasks)).toEqual([{ ...mine, goalId: null }])
    expect(mine.goalId).toBe(goalId)
  })
})
