import { describe, expect, it } from 'vitest'
import { findTable } from './table.ts'
import type { Cell, Row, Sheet } from './types.ts'

const t = (value: string): Cell => ({ kind: 'text', value })
const n = (value: number): Cell => ({ kind: 'number', value, percent: false })

function sheet(rows: Row[]): Sheet {
  return { name: 'Sheet', hidden: false, rows }
}

describe('findTable', () => {
  it('uses the first row as the header when it has labels', () => {
    const table = findTable(
      sheet([
        [t('Task'), t('Status')],
        [t('Draft'), t('Done')],
        [t('Review'), t('Not started')],
      ]),
    )

    expect(table?.headerRow).toBe(1)
    expect(table?.columns.map((column) => column.header)).toEqual(['Task', 'Status'])
    expect(table?.rows.map((row) => row.number)).toEqual([2, 3])
  })

  it('skips title and instruction rows above the header', () => {
    const table = findTable(
      sheet([
        [t('Synopsis change tracker')],
        [t('Edit the Status column. Counts update automatically.')],
        [t('#'), t('Section'), t('Change required'), t('Status')],
        [n(1), t('Introduction'), t('Add two lines on scope'), t('Not started')],
      ]),
    )

    expect(table?.headerRow).toBe(3)
    expect(table?.rows).toHaveLength(1)
  })

  it('drops summary blocks after a gap and totals rows', () => {
    const table = findTable(
      sheet([
        [t('#'), t('Section'), t('Change'), t('Status')],
        [n(1), t('Intro'), t('Rewrite'), t('Done')],
        [n(2), t('Survey'), t('Add sources'), t('Not started')],
        [null, t('Total'), n(2)],
        [],
        [null, t('Not started'), n(1)],
        [null, t('Done'), n(1)],
      ]),
    )

    expect(table?.rows.map((row) => row.number)).toEqual([2, 3])
  })

  it('keeps later blocks that have the same shape', () => {
    const table = findTable(
      sheet([[t('Item'), t('Kind')], [t('Bash'), t('Learn')], [], [t('NodeSentry'), t('Build')]]),
    )

    expect(table?.rows.map((row) => row.number)).toEqual([2, 4])
  })

  it('accepts a single "Task" column', () => {
    const table = findTable(sheet([[t('Tasks')], [t('Buy milk')], [t('Call Sam')]]))

    expect(table?.columns).toEqual([{ index: 0, header: 'Tasks' }])
    expect(table?.rows).toHaveLength(2)
  })

  it('aligns cells with header columns when the table starts mid-sheet', () => {
    const table = findTable(
      sheet([
        [null, t('Label'), t('Value')],
        [null, t('Solved'), n(3)],
      ]),
    )

    expect(table?.columns.map((column) => column.index)).toEqual([1, 2])
    expect(table?.rows[0]?.cells).toEqual([t('Solved'), n(3)])
  })

  it('renames duplicate headers', () => {
    const table = findTable(
      sheet([
        [t('Notes'), t('Notes')],
        [t('a'), t('b')],
      ]),
    )

    expect(table?.columns.map((column) => column.header)).toEqual(['Notes', 'Notes (2)'])
  })

  it('returns null when nothing looks like a header', () => {
    expect(
      findTable(
        sheet([
          [t('Total problems'), n(252)],
          [t('Solved'), n(0)],
        ]),
      ),
    ).toBeNull()
    expect(findTable(sheet([]))).toBeNull()
  })
})
