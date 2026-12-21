import { describe, expect, it } from 'vitest'
import { buildWorkbook, excelDate, percent } from '../test/workbooks.ts'
import { readWorkbook } from './read.ts'

describe('readWorkbook', () => {
  it('normalises cells into typed values', () => {
    const file = buildWorkbook([
      {
        name: 'Plan',
        rows: [
          ['Item', 'Done', 'Progress', 'Due', 'Hours', 'Owner'],
          ['  Write the parser  ', true, percent(0.5), excelDate('2027-01-31'), 3, '—'],
          ['Ship it', false, null, null, null, null],
        ],
      },
    ])

    const [sheet] = readWorkbook(file, 'plan.xlsx').sheets

    expect(sheet?.name).toBe('Plan')
    expect(sheet?.rows[1]).toEqual([
      { kind: 'text', value: 'Write the parser' },
      { kind: 'boolean', value: true },
      { kind: 'number', value: 0.5, percent: true },
      { kind: 'date', value: '2027-01-31' },
      { kind: 'number', value: 3, percent: false },
    ])
    expect(sheet?.rows[2]).toEqual([
      { kind: 'text', value: 'Ship it' },
      { kind: 'boolean', value: false },
    ])
  })

  it('keeps a text cell’s hyperlink', () => {
    const file = buildWorkbook([
      {
        name: 'Problems',
        rows: [
          ['Problem'],
          [{ t: 's', v: 'Two Sum', l: { Target: 'https://leetcode.com/problems/two-sum/' } }],
        ],
      },
    ])
    const [sheet] = readWorkbook(file, 'problems.xlsx').sheets
    expect(sheet?.rows[1]).toEqual([
      { kind: 'text', value: 'Two Sum', link: 'https://leetcode.com/problems/two-sum/' },
    ])
  })

  it('keeps sheet order and visibility', () => {
    const file = buildWorkbook([
      { name: 'Tasks', rows: [['Task'], ['One']] },
      { name: 'Options', rows: [['Done']], hidden: true },
    ])

    const { fileName, sheets } = readWorkbook(file, 'tracker.xlsx')

    expect(fileName).toBe('tracker.xlsx')
    expect(sheets.map(({ name, hidden }) => [name, hidden])).toEqual([
      ['Tasks', false],
      ['Options', true],
    ])
  })

  it('reads CSV files', () => {
    const file = buildWorkbook(
      [
        {
          name: 'Sheet1',
          rows: [
            ['Task', 'Status'],
            ['Read docs', 'Done'],
          ],
        },
      ],
      'csv',
    )

    const [sheet] = readWorkbook(file, 'tasks.csv').sheets

    expect(sheet?.rows).toEqual([
      [
        { kind: 'text', value: 'Task' },
        { kind: 'text', value: 'Status' },
      ],
      [
        { kind: 'text', value: 'Read docs' },
        { kind: 'text', value: 'Done' },
      ],
    ])
  })
})
