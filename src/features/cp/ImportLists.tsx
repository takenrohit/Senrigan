import { FileSpreadsheet } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'
import { useCp } from '../../data/cp/cpStore.ts'
import { platformNames } from '../../data/cp/problems.ts'
import {
  nameFromFile,
  planImport,
  problemCount,
  type ImportChoices,
  type ProblemWorkbook,
} from '../../data/cp/sheetImport.ts'
import { joinList, plural } from '../../lib/format.ts'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import { ACCEPTED_EXTENSIONS } from '../import/session.ts'
import { useCpImport } from './cpImport.ts'
import styles from './ImportLists.module.css'

const ONE_LIST = ''
const PREVIEW_LISTS = 8
const PREVIEW_ROWS = 3

/** "Creates 15 lists and adds to 2 lists you already have:" */
function leadOf(created: number, extended: number): string {
  const parts: string[] = []
  if (created > 0) parts.push(`Creates ${plural(created, 'list')}`)
  if (extended > 0) {
    parts.push(`${created > 0 ? 'adds' : 'Adds'} to ${plural(extended, 'list')} you already have`)
  }
  return `${parts.join(' and ')}:`
}

/** "Import a spreadsheet" in the page header. */
export function ImportButton() {
  const open = useCpImport((state) => state.open)
  const reading = useCpImport((state) => state.session.status === 'reading')
  const input = useRef<HTMLInputElement>(null)

  return (
    <>
      <Button disabled={reading} onClick={() => input.current?.click()}>
        <FileSpreadsheet size={14} aria-hidden="true" />
        Import a spreadsheet
      </Button>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED_EXTENSIONS.join(',')}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) void open(file)
          event.target.value = ''
        }}
      />
    </>
  )
}

/** The file being imported: reading it, what it would add, or why it can't be read. */
export function ImportReview() {
  const session = useCpImport((state) => state.session)
  const reset = useCpImport((state) => state.reset)

  switch (session.status) {
    case 'idle':
      return null
    case 'reading':
      return (
        <Card title="Import problem lists">
          <output className={styles.note}>Reading {session.fileName}…</output>
        </Card>
      )
    case 'error':
      return (
        <Card title="Import problem lists">
          <p className={styles.error} role="alert">
            <strong>{session.fileName}:</strong> {session.message}
          </p>
          <div className={styles.actions}>
            <Button variant="ghost" onClick={reset}>
              Dismiss
            </Button>
          </div>
        </Card>
      )
    case 'review':
      return <Review found={session.found} choices={session.choices} />
  }
}

function Review({ found, choices }: { found: ProblemWorkbook; choices: ImportChoices }) {
  const choose = useCpImport((state) => state.choose)
  const reset = useCpImport((state) => state.reset)
  const lists = useCp((state) => state.lists)
  const items = useCp((state) => state.items)
  const solves = useCp((state) => state.solves)
  const importPlan = useCp((state) => state.importPlan)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const groupId = useId()
  const topicId = useId()
  const remarksId = useId()

  const plan = useMemo(
    () => planImport(found, choices, { lists, items, solves }),
    [found, choices, lists, items, solves],
  )
  const adding = plan.lists.filter((list) => list.items.length > 0)
  const newLists = adding.filter((list) => !list.existingId)
  const added = adding.reduce((sum, list) => sum + list.items.length, 0)
  const alreadyListed = plan.lists.reduce((sum, list) => sum + list.alreadyListed, 0)
  const remarksFilled = plan.lists.reduce((sum, list) => sum + list.remarksFor.length, 0)
  const withRemarks = adding.reduce(
    (sum, list) => sum + list.items.filter((item) => item.remarks).length,
    0,
  )
  const nothingToDo = added === 0 && plan.solves.length === 0 && remarksFilled === 0
  const unlinked = found.sheets.flatMap((sheet) => sheet.unlinked)
  const platforms = [
    ...new Set(
      found.sheets.flatMap((sheet) => sheet.problems.map((p) => platformNames[p.platform])),
    ),
  ]
  const singleList = found.sheets.length === 1 ? nameFromFile(found.fileName) : null

  async function submit() {
    setBusy(true)
    setError(null)
    const failure = await importPlan(plan)
    setBusy(false)
    if (failure) setError(failure)
    else reset()
  }

  return (
    <Card title="Import problem lists">
      <div className={styles.summary}>
        <p className={styles.file}>{found.fileName}</p>
        <p className={styles.note}>
          {plural(problemCount(found), `${joinList(platforms)} problem`)} in{' '}
          {joinList(found.sheets.map((sheet) => `“${sheet.name}”`))}.
          {found.ignored.length > 0 &&
            ` ${joinList(found.ignored.map((name) => `“${name}”`))} ${
              found.ignored.length === 1 ? 'has' : 'have'
            } no problem links, so ${found.ignored.length === 1 ? 'it’s' : 'they’re'} left out.`}
        </p>
      </div>

      <div className={styles.choices}>
        <div className={styles.choice}>
          <label htmlFor={groupId}>Make a list for each</label>
          <select
            id={groupId}
            className={styles.select}
            value={choices.groupBy ?? ONE_LIST}
            onChange={(event) => choose({ groupBy: event.target.value || null })}
          >
            {found.columns.map((header) => (
              <option key={header} value={header}>
                {header}
              </option>
            ))}
            <option value={ONE_LIST}>
              {singleList ? `Nothing: one list, “${singleList}”` : 'Nothing: one list per sheet'}
            </option>
          </select>
        </div>
        <div className={styles.choice}>
          <label htmlFor={topicId}>Topic of each problem</label>
          <select
            id={topicId}
            className={styles.select}
            value={choices.topicFrom ?? ONE_LIST}
            onChange={(event) => choose({ topicFrom: event.target.value || null })}
          >
            {found.columns.map((header) => (
              <option key={header} value={header}>
                {header}
              </option>
            ))}
            <option value={ONE_LIST}>The platform’s own tags</option>
          </select>
        </div>
        {found.remarkColumns.length > 0 && (
          <div className={styles.choice}>
            <label htmlFor={remarksId}>Remarks from</label>
            <select
              id={remarksId}
              className={styles.select}
              value={choices.remarksFrom ?? ONE_LIST}
              onChange={(event) => choose({ remarksFrom: event.target.value || null })}
            >
              {found.remarkColumns.map((header) => (
                <option key={header} value={header}>
                  {header}
                </option>
              ))}
              <option value={ONE_LIST}>No remarks</option>
            </select>
          </div>
        )}
      </div>

      {adding.length > 0 && (
        <div>
          <p className={styles.lead}>{leadOf(newLists.length, adding.length - newLists.length)}</p>
          <ul className={styles.lists} aria-label="Lists this import adds to">
            {adding.slice(0, PREVIEW_LISTS).map((list) => (
              <li key={list.title}>
                <span className={styles.listTitle}>{list.title}</span>
                <span className={styles.count}>
                  {list.existingId ? `+${list.items.length}` : list.items.length}
                </span>
              </li>
            ))}
          </ul>
          {adding.length > PREVIEW_LISTS && (
            <p className={styles.hint}>and {plural(adding.length - PREVIEW_LISTS, 'more list')}</p>
          )}
        </div>
      )}

      <ul className={styles.notes}>
        {found.difficultyColumns.length > 0 && (
          <li>
            Difficulty comes from the{' '}
            {joinList(found.difficultyColumns.map((header) => `“${header}”`))}{' '}
            {found.difficultyColumns.length === 1 ? 'column' : 'columns'} until the platform’s is
            known.
          </li>
        )}
        {plan.solves.length > 0 && (
          <li>Ticks off {plural(plan.solves.length, 'problem')} the file marks solved.</li>
        )}
        {withRemarks > 0 && choices.remarksFrom && (
          <li>
            {plural(withRemarks, 'new problem')} {withRemarks === 1 ? 'gets' : 'get'} remarks from “
            {choices.remarksFrom}”.
          </li>
        )}
        {remarksFilled > 0 && (
          <li>
            Adds remarks to {plural(remarksFilled, 'problem')} already in your lists that{' '}
            {remarksFilled === 1 ? 'has' : 'have'} none. Remarks you’ve written stay as they are.
          </li>
        )}
        {alreadyListed > 0 && (
          <li>
            {plural(alreadyListed, 'problem')}{' '}
            {alreadyListed === 1
              ? 'is already in your lists and stays as it is.'
              : 'are already in your lists and stay as they are.'}
          </li>
        )}
        {unlinked.length > 0 && (
          <li>
            {plural(unlinked.length, 'row')} {unlinked.length === 1 ? 'has' : 'have'} no LeetCode or
            Codeforces link, so {unlinked.length === 1 ? 'it’s' : 'they’re'} left out:{' '}
            {joinList([
              ...unlinked.slice(0, PREVIEW_ROWS).map((row) => row.title),
              ...(unlinked.length > PREVIEW_ROWS
                ? [plural(unlinked.length - PREVIEW_ROWS, 'more')]
                : []),
            ])}
            .
          </li>
        )}
      </ul>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <div className={styles.actions}>
        <Button variant="primary" disabled={busy || nothingToDo} onClick={() => void submit()}>
          {busy
            ? 'Importing…'
            : added > 0
              ? `Import ${plural(added, 'problem')}`
              : plan.solves.length > 0
                ? `Tick off ${plural(plan.solves.length, 'problem')}`
                : remarksFilled > 0
                  ? `Add remarks to ${plural(remarksFilled, 'problem')}`
                  : 'Nothing new to import'}
        </Button>
        <Button variant="ghost" onClick={reset} disabled={busy}>
          Cancel
        </Button>
      </div>
    </Card>
  )
}
