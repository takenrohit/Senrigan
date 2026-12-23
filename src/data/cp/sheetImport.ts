import type { ISODate } from '../../lib/dates.ts'
import { findTable, type DataRow, type Table } from '../../workbook/table.ts'
import { cellText, normalize } from '../../workbook/text.ts'
import type { Cell, Workbook } from '../../workbook/types.ts'
import { isDone, readHeader, type Role } from '../../workbook/vocabulary.ts'
import type { CpList, Difficulty, ListItem, Solve } from './cpApi.ts'
import { parseProblemLink, problemKey, type ProblemRef } from './problems.ts'

/** A problem found on one row of a sheet. */
export interface FoundProblem extends ProblemRef {
  /** One-based spreadsheet row. */
  row: number
  /** The row's name for it, or the link when the row has no name column. */
  title: string
  /** Text of the row's columns that can split problems into lists or give them a topic, by header. */
  values: Record<string, string>
  /** Text of the row's columns that can become remarks, by header. */
  texts: Record<string, string>
  /** Set when the row marks the problem solved: with the date it gives, if any. */
  solved: { on: ISODate | null } | null
  /** From the sheet's difficulty column, if it has one. */
  difficulty: Difficulty | null
}

export interface ProblemSheet {
  name: string
  problems: FoundProblem[]
  /** Rows with a name but no problem link. They can't be added to a list. */
  unlinked: { row: number; title: string }[]
  /** Header of the column that gives each problem's difficulty, if any. */
  difficultyColumn: string | null
}

export interface ProblemWorkbook {
  fileName: string
  sheets: ProblemSheet[]
  /** Sheets without problem links, which the import leaves out. */
  ignored: string[]
  /** Headers that can split the problems into lists or give each one a topic, in sheet order. */
  columns: string[]
  /** Headers of free-text columns, such as notes, that can become each problem's remarks. */
  remarkColumns: string[]
  /** What the import suggests, from the headers. Null means one list, the platform's tags, or no remarks. */
  suggested: ImportChoices
  /** Headers of the sheets' difficulty columns. */
  difficultyColumns: string[]
}

export interface ImportChoices {
  /** Header whose values become list names; null puts everything in one list per sheet. */
  groupBy: string | null
  /** Header whose values become each problem's topic; null keeps the platform's tags. */
  topicFrom: string | null
  /** Header whose text becomes each problem's remarks; null imports none. */
  remarksFrom: string | null
}

export interface PlannedList {
  title: string
  /** Set when the account already has a list with this name; new problems go at its end. */
  existingId: string | null
  /** Problems this import adds, in sheet order. */
  items: (ProblemRef & { topic: string | null; difficulty: Difficulty | null; remarks: string })[]
  /** Problems from the sheet that are already in the existing list. */
  alreadyListed: number
  /** Problems already in the list, with no remarks, that get the sheet's. */
  remarksFor: (ProblemRef & { remarks: string })[]
}

export interface ImportPlan {
  lists: PlannedList[]
  /** Problems the sheet marks solved that the account hasn't ticked off yet. */
  solves: Omit<Solve, 'source'>[]
}

const MAX_TITLE = 120
const MAX_TOPIC = 80
/** The same limit as the `list_items.remarks` check in the database. */
const MAX_REMARKS = 5000
/** Copies a browser saves as "file (1).xlsx", and Excel's default sheet names. */
const COPY_SUFFIX = /\s*\(\d+\)$/
const DEFAULT_SHEET = /^sheet ?\d*$/i

const GROUP_HEADER =
  /\b(topics?|categor(y|ies)|sections?|chapters?|modules?|phases?|tracks?|weeks?|days?|groups?|units?|lists?|areas?|themes?|sheets?)\b/
/** Checked in order: the first header matching any of these is the suggested topic. */
const TOPIC_HEADERS = [
  /\bsub ?-?(topic|categor|section)/,
  /\b(patterns?|techniques?|approach(es)?|concepts?|skills?)\b/,
  /\b(topics?|tags?)\b/,
]
const NAME_HEADER = /\b(questions?|problems?|titles?|names?|concepts?|tasks?|items?)\b/
const LINK_HEADER = /\b(links?|urls?|hrefs?)\b/
const PLATFORM_HEADER = /\b(platforms?|sites?|judges?|sources?|websites?)\b/
const DIFFICULTY_HEADER = /\b(difficult(y|ies)|levels?|hardness)\b/
const DIFFICULTIES: Record<string, Difficulty> = {
  easy: 'Easy',
  medium: 'Medium',
  med: 'Medium',
  hard: 'Hard',
}
/** Average length above which a column reads as descriptions rather than labels. */
const MAX_LABEL_LENGTH = 40
/** Columns that describe a row's progress or itself, rather than what it's about. */
const NOT_CHOICES: Role[] = [
  'status',
  'done',
  'completed',
  'due',
  'date',
  'notes',
  'outcome',
  'index',
  'progress',
]

function linkIn(cell: Cell | null): ProblemRef | null {
  if (cell?.kind !== 'text') return null
  return parseProblemLink(cell.link ?? '') ?? parseProblemLink(cell.value)
}

/** The column with the most problem links, if any row has one. */
function findLinkColumn(table: Table): number | null {
  let best: number | null = null
  let most = 0
  table.columns.forEach((_, i) => {
    const count = table.rows.filter((row) => linkIn(row.cells[i] ?? null)).length
    if (count > most) {
      best = i
      most = count
    }
  })
  return best
}

/**
 * A column of names: the link column itself when its links are hyperlinks on
 * names, then by header, then the first text column that isn't the link.
 */
function findNameColumn(table: Table, link: number | null): number | null {
  const hyperlinkedNames =
    link !== null &&
    table.rows.some((row) => {
      const cell = row.cells[link]
      return cell?.kind === 'text' && cell.link !== undefined && !parseProblemLink(cell.value)
    })
  if (hyperlinkedNames) return link
  const headers = table.columns.map((column) => normalize(column.header))
  const named = headers.findIndex(
    (header, i) => i !== link && NAME_HEADER.test(header) && !LINK_HEADER.test(header),
  )
  if (named >= 0) return named
  const text = table.columns.findIndex(
    (column, i) =>
      i !== link &&
      readHeader(column.header).role !== 'index' &&
      table.rows.filter((row) => row.cells[i]?.kind === 'text').length >= table.rows.length / 2,
  )
  return text >= 0 ? text : null
}

interface StatusColumns {
  status: number[]
  completed: number[]
}

function findStatusColumns(table: Table): StatusColumns {
  const found: StatusColumns = { status: [], completed: [] }
  table.columns.forEach((column, i) => {
    const { role } = readHeader(column.header)
    if (role === 'status' || role === 'done') found.status.push(i)
    if (role === 'completed') found.completed.push(i)
  })
  return found
}

function solvedOn(row: DataRow, columns: StatusColumns): FoundProblem['solved'] {
  const date = columns.completed
    .map((i) => row.cells[i])
    .find((cell): cell is Extract<Cell, { kind: 'date' }> => cell?.kind === 'date')
  if (date) return { on: date.value }
  const marked = columns.status.some((i) => {
    const cell = row.cells[i]
    if (cell?.kind === 'boolean') return cell.value
    const text = cellText(cell)
    // "Solved", "Done", "Yes" or a tick. "Revise" and "Attempted" aren't solved yet.
    return text !== '' && isDone(text)
  })
  return marked ? { on: null } : null
}

/**
 * Text columns with short values that repeat: these can name lists or topics.
 * Columns with a row's own name, link, status, dates or notes can't.
 */
function findChoiceColumns(
  table: Table,
  rows: DataRow[],
  taken: Set<number>,
): { index: number; header: string }[] {
  return table.columns.flatMap((column, i) => {
    const { role } = readHeader(column.header)
    if (taken.has(i) || (role && NOT_CHOICES.includes(role))) return []
    // The link already says which platform a problem is on.
    if (PLATFORM_HEADER.test(normalize(column.header))) return []
    const values = rows.map((row) => row.cells[i] ?? null).filter((cell) => cell !== null)
    if (values.length < rows.length / 2 || values.some((cell) => cell.kind !== 'text')) return []
    const texts = values.map(cellText)
    const distinct = new Set(texts.map(normalize)).size
    const length = texts.reduce((sum, text) => sum + text.length, 0) / texts.length
    // Different on every row, or long like a description: not something to group by.
    const describes = distinct === texts.length || length > MAX_LABEL_LENGTH
    if (distinct < 2 || describes || texts.some((text) => text.length > MAX_TOPIC)) return []
    return [{ index: i, header: column.header }]
  })
}

/** Columns that track progress or identify the row; anything else in words can be a remark. */
const NOT_REMARKS: Role[] = ['status', 'done', 'completed', 'due', 'date', 'index', 'progress']

/**
 * Columns of free text, such as notes or what to learn from a problem, with
 * something written on at least one row. Short repeated labels are choices
 * for lists and topics instead, unless the header says they're notes.
 */
function findRemarkColumns(
  table: Table,
  rows: DataRow[],
  taken: Set<number>,
): { index: number; header: string }[] {
  return table.columns.flatMap((column, i) => {
    const { role } = readHeader(column.header)
    if (taken.has(i) || (role && NOT_REMARKS.includes(role))) return []
    if (PLATFORM_HEADER.test(normalize(column.header))) return []
    const cells = rows.map((row) => row.cells[i] ?? null)
    if (!cells.some((cell) => cell?.kind === 'text')) return []
    if (cells.some((cell) => cell !== null && cell.kind !== 'text' && cell.kind !== 'number')) {
      return []
    }
    return [{ index: i, header: column.header }]
  })
}

function difficultyIn(cell: Cell | null | undefined): Difficulty | null {
  return cell?.kind === 'text' ? (DIFFICULTIES[normalize(cell.value)] ?? null) : null
}

/**
 * A column where every value is Easy, Medium or Hard, filled on at least half
 * the rows with links. A header like "Difficulty" wins if several qualify.
 */
function findDifficultyColumn(table: Table, rows: DataRow[], taken: Set<number>): number | null {
  if (rows.length === 0) return null
  const candidates = table.columns.flatMap((column, i) => {
    if (taken.has(i)) return []
    const values = rows.map((row) => row.cells[i] ?? null).filter((cell) => cell !== null)
    if (values.length < rows.length / 2 || !values.every((cell) => difficultyIn(cell))) return []
    return [{ index: i, named: DIFFICULTY_HEADER.test(normalize(column.header)) }]
  })
  return (candidates.find((candidate) => candidate.named) ?? candidates[0])?.index ?? null
}

function readSheet(
  name: string,
  table: Table,
): ProblemSheet & { choices: string[]; remarkColumns: string[] } {
  const link = findLinkColumn(table)
  const nameColumn = findNameColumn(table, link)
  const statuses = findStatusColumns(table)

  const linked: { row: DataRow; ref: ProblemRef }[] = []
  const unlinked: ProblemSheet['unlinked'] = []
  for (const row of table.rows) {
    // The link column first, then a hyperlink on any cell, such as the problem's name.
    const ref =
      (link === null ? null : linkIn(row.cells[link] ?? null)) ??
      row.cells.map(linkIn).find((found) => found !== null) ??
      null
    const title = nameColumn === null ? '' : cellText(row.cells[nameColumn])
    if (ref) linked.push({ row, ref })
    else if (title) unlinked.push({ row: row.number, title })
  }

  const taken = new Set(
    [link, nameColumn, ...statuses.status, ...statuses.completed].filter((i) => i !== null),
  )
  const linkedRows = linked.map(({ row }) => row)
  const choices = findChoiceColumns(table, linkedRows, taken)
  // Still offered as a choice too: someone may want a list per difficulty.
  const difficulty = findDifficultyColumn(table, linkedRows, taken)
  const choiceIndexes = new Set(choices.map((choice) => choice.index))
  const remarkColumns = findRemarkColumns(
    table,
    linkedRows,
    new Set([...taken, ...(difficulty === null ? [] : [difficulty])]),
  ).filter(({ index, header }) => !choiceIndexes.has(index) || readHeader(header).role === 'notes')

  return {
    name,
    choices: choices.map((choice) => choice.header),
    remarkColumns: remarkColumns.map((column) => column.header),
    unlinked,
    difficultyColumn: difficulty === null ? null : (table.columns[difficulty]?.header ?? null),
    problems: linked.map(({ row, ref }) => ({
      ...ref,
      row: row.number,
      title:
        (nameColumn === null ? '' : cellText(row.cells[nameColumn])) ||
        cellText(link === null ? null : row.cells[link]),
      values: Object.fromEntries(
        choices.flatMap(({ index, header }) => {
          const text = cellText(row.cells[index]).trim()
          return text ? [[header, text]] : []
        }),
      ),
      texts: Object.fromEntries(
        remarkColumns.flatMap(({ index, header }) => {
          const text = cellText(row.cells[index]).trim()
          return text ? [[header, text]] : []
        }),
      ),
      solved: solvedOn(row, statuses),
      difficulty: difficulty === null ? null : difficultyIn(row.cells[difficulty]),
    })),
  }
}

function suggest(columns: string[], remarkColumns: string[]): ImportChoices {
  const groupBy = columns.find((header) => GROUP_HEADER.test(normalize(header))) ?? null
  const rest = columns.filter((header) => header !== groupBy)
  const topicFrom =
    TOPIC_HEADERS.map((pattern) => rest.find((header) => pattern.test(normalize(header)))).find(
      (header) => header !== undefined,
    ) ?? null
  // Only a column the sheet calls notes or remarks; other free text may not be the user's own words.
  const remarksFrom = remarkColumns.find((header) => readHeader(header).role === 'notes') ?? null
  return { groupBy, topicFrom, remarksFrom }
}

/** Finds the problems in every visible sheet that has problem links. */
export function findProblems(workbook: Workbook): ProblemWorkbook {
  const sheets: ProblemSheet[] = []
  const ignored: string[] = []
  const columns: string[] = []
  const remarkColumns: string[] = []
  const addTo = (seen: string[], header: string) => {
    if (!seen.some((other) => normalize(other) === normalize(header))) seen.push(header)
  }

  for (const sheet of workbook.sheets) {
    if (sheet.hidden) continue
    const table = findTable(sheet)
    const found = table ? readSheet(sheet.name, table) : null
    if (!found || found.problems.length === 0) {
      ignored.push(sheet.name)
      continue
    }
    const { choices, remarkColumns: remarks, ...rest } = found
    sheets.push(rest)
    for (const header of choices) addTo(columns, header)
    for (const header of remarks) addTo(remarkColumns, header)
  }

  const difficultyColumns = [
    ...new Set(sheets.flatMap((sheet) => (sheet.difficultyColumn ? [sheet.difficultyColumn] : []))),
  ]
  return {
    fileName: workbook.fileName,
    sheets,
    ignored,
    columns,
    remarkColumns,
    suggested: suggest(columns, remarkColumns),
    difficultyColumns,
  }
}

/** "DSA_Master_Tracker (1).xlsx" becomes "DSA Master Tracker". */
export function nameFromFile(fileName: string): string {
  const name = fileName
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(COPY_SUFFIX, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return name || 'Imported problems'
}

/** The list a sheet's problems go into when they aren't split by a column. */
function defaultListName(found: ProblemWorkbook, sheet: ProblemSheet): string {
  return found.sheets.length === 1 || DEFAULT_SHEET.test(sheet.name)
    ? nameFromFile(found.fileName)
    : sheet.name
}

/** The text under `header` in one of a problem's records, matching headers loosely. */
function lookUp(record: Record<string, string>, header: string | null): string | null {
  if (!header) return null
  const key = Object.keys(record).find((name) => normalize(name) === normalize(header))
  return key ? (record[key] ?? null) : null
}

const valueOf = (problem: FoundProblem, header: string | null) => lookUp(problem.values, header)
const remarksOf = (problem: FoundProblem, header: string | null) =>
  lookUp(problem.texts, header)?.slice(0, MAX_REMARKS).trim() ?? ''

/** Local noon on the date, so the day survives any time zone. */
function solvedAtOf(on: ISODate | null, now: Date): string {
  if (!on) return now.toISOString()
  const [year = 1970, month = 1, day = 1] = on.split('-').map(Number)
  return new Date(year, month - 1, day, 12).toISOString()
}

export interface ExistingCp {
  lists: CpList[]
  items: ListItem[]
  solves: Record<string, Solve>
}

/**
 * What importing would add to the account: lists named after the chosen
 * column, with the problems the account doesn't have in them yet, and the
 * solves it hasn't recorded. A problem already listed only gets the sheet's
 * remarks, and only if it has none.
 */
export function planImport(
  found: ProblemWorkbook,
  choices: ImportChoices,
  existing: ExistingCp,
  now: Date = new Date(),
): ImportPlan {
  interface Building {
    list: PlannedList
    /** Problems the account's list already has, by key. */
    listed: Map<string, ListItem>
    /** Problems this import has handled for the list, added or already there. */
    handled: Set<string>
  }
  const lists = new Map<string, Building>()

  for (const sheet of found.sheets) {
    for (const problem of sheet.problems) {
      const title = (valueOf(problem, choices.groupBy) ?? defaultListName(found, sheet))
        .slice(0, MAX_TITLE)
        .trim()
      const name = normalize(title)
      let building = lists.get(name)
      if (!building) {
        const match = existing.lists.find((candidate) => normalize(candidate.title) === name)
        building = {
          list: {
            title,
            existingId: match?.id ?? null,
            items: [],
            alreadyListed: 0,
            remarksFor: [],
          },
          listed: new Map(
            existing.items
              .filter((item) => item.listId === match?.id)
              .map((item) => [problemKey(item), item]),
          ),
          handled: new Set(),
        }
        lists.set(name, building)
      }
      const key = problemKey(problem)
      // A problem listed twice under the same name goes in once.
      if (building.handled.has(key)) continue
      building.handled.add(key)
      const remarks = remarksOf(problem, choices.remarksFrom)
      const listed = building.listed.get(key)
      if (listed) {
        building.list.alreadyListed++
        if (remarks && !listed.remarks) {
          building.list.remarksFor.push({ platform: problem.platform, slug: problem.slug, remarks })
        }
        continue
      }
      const topic = valueOf(problem, choices.topicFrom)?.slice(0, MAX_TOPIC).trim() || null
      building.list.items.push({
        platform: problem.platform,
        slug: problem.slug,
        topic,
        difficulty: problem.difficulty,
        remarks,
      })
    }
  }

  const solves = new Map<string, Omit<Solve, 'source'>>()
  for (const sheet of found.sheets) {
    for (const problem of sheet.problems) {
      const key = problemKey(problem)
      if (!problem.solved || existing.solves[key] || solves.has(key)) continue
      solves.set(key, {
        platform: problem.platform,
        slug: problem.slug,
        solvedAt: solvedAtOf(problem.solved.on, now),
      })
    }
  }

  return {
    lists: [...lists.values()].map((building) => building.list),
    solves: [...solves.values()],
  }
}

/** How many rows with a problem link the workbook has. */
export function problemCount(found: ProblemWorkbook): number {
  return found.sheets.reduce((sum, sheet) => sum + sheet.problems.length, 0)
}
