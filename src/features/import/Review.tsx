import { useMemo, useState } from 'react'
import { findPreviousImport } from '../../data/importPlan.ts'
import { useApp } from '../../data/store.ts'
import { formatDateTime, plural } from '../../lib/format.ts'
import { Button } from '../../ui/Button.tsx'
import { Segmented } from '../../ui/Segmented.tsx'
import type { ImportKind, SheetAnalysis, WorkbookAnalysis } from '../../workbook/analyze.ts'
import { extract, type ImportKinds, type SheetYield } from '../../workbook/extract.ts'
import { cellText } from '../../workbook/text.ts'
import { describeExtraction, KIND_LABELS, roleLabel, yieldText } from './labels.ts'
import styles from './Review.module.css'
import { useImportSession } from './session.ts'

const PREVIEW_ROWS = 5

interface ReviewProps {
  fileName: string
  analysis: WorkbookAnalysis
  kinds: ImportKinds
  onImported(): void
}

export function Review({ fileName, analysis, kinds, onImported }: ReviewProps) {
  const extraction = useMemo(() => extract(analysis, kinds), [analysis, kinds])
  const previous = useApp((state) => findPreviousImport(state, fileName))
  const importWorkbook = useApp((state) => state.importWorkbook)
  const notify = useApp((state) => state.notify)
  const setKind = useImportSession((state) => state.setKind)
  const reset = useImportSession((state) => state.reset)
  const [saving, setSaving] = useState(false)

  const summary = describeExtraction(extraction)
  const importable = analysis.sheets.filter((sheet) => sheet.options.length > 0)
  const skipped = analysis.sheets.filter((sheet) => sheet.options.length === 0)

  async function confirm() {
    setSaving(true)
    try {
      await importWorkbook(analysis, kinds)
      notify({ message: `Imported ${summary} from ${fileName}.` })
      reset()
      onImported()
    } catch {
      notify({ message: "Couldn't save the import, so nothing changed.", tone: 'error' })
      setSaving(false)
    }
  }

  return (
    <section className={styles.review} aria-labelledby="review-title">
      <header className={styles.header}>
        <h2 id="review-title" className={styles.file}>
          {fileName}
        </h2>
        <p className={styles.meta}>
          {plural(analysis.sheets.length, 'sheet')} ·{' '}
          {previous
            ? `Replaces the import from ${formatDateTime(previous.importedAt)}. Ticked tasks and logged time are kept.`
            : 'Check what each sheet becomes, then import.'}
        </p>
      </header>

      <ol className={styles.sheets}>
        {importable.map((sheet) => (
          <SheetCard
            key={sheet.name}
            sheet={sheet}
            kind={kinds[sheet.name] ?? 'skip'}
            sheetYield={extraction.yields[sheet.name]}
            onKind={(kind) => setKind(sheet.name, kind)}
          />
        ))}
      </ol>

      {skipped.length > 0 && (
        <div className={styles.skipped}>
          <h3 className={styles.skippedTitle}>Not imported</h3>
          <ul>
            {skipped.map((sheet) => (
              <li key={sheet.name} className={styles.skippedRow}>
                <span className={styles.skippedName}>{sheet.name}</span>
                <span className={styles.reason}>{sheet.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <footer className={styles.footer}>
        <p className={styles.summary}>
          {summary ? `Creates ${summary}.` : 'Nothing is selected to import.'}
        </p>
        <Button variant="ghost" onClick={reset} disabled={saving}>
          Cancel
        </Button>
        <Button variant="primary" onClick={() => void confirm()} disabled={!summary || saving}>
          {saving ? 'Importing…' : 'Import'}
        </Button>
      </footer>
    </section>
  )
}

interface SheetCardProps {
  sheet: SheetAnalysis
  kind: ImportKind
  sheetYield: SheetYield | undefined
  onKind(kind: ImportKind): void
}

function SheetCard({ sheet, kind, sheetYield, onKind }: SheetCardProps) {
  return (
    <li className={styles.sheet} data-skipped={kind === 'skip' || undefined}>
      <div className={styles.sheetHead}>
        <h3 className={styles.sheetName}>{sheet.name}</h3>
        <span className={styles.yield}>{yieldText(kind, sheetYield)}</span>
        <Segmented
          label={`Import ${sheet.name} as`}
          value={kind}
          options={sheet.options.map((option) => ({ value: option, label: KIND_LABELS[option] }))}
          onChange={onKind}
        />
      </div>
      <p className={styles.reason}>{sheet.reason}</p>
      {kind !== 'skip' && (
        <ul className={styles.columns} aria-label={`Columns in ${sheet.name}`}>
          {sheet.columns.map((column) => {
            const label = roleLabel(column, kind)
            return (
              <li
                key={column.position}
                className={styles.column}
                data-muted={label.muted || undefined}
              >
                <span className={styles.columnHeader}>{column.header}</span>
                <span className={styles.columnRole}>{label.text}</span>
              </li>
            )
          })}
        </ul>
      )}
      <Preview sheet={sheet} />
    </li>
  )
}

function Preview({ sheet }: { sheet: SheetAnalysis }) {
  const rows = sheet.table?.rows ?? []
  if (rows.length === 0) return null
  const shown = rows.slice(0, PREVIEW_ROWS)

  return (
    <details className={styles.preview}>
      <summary className={styles.previewToggle}>
        {rows.length > shown.length
          ? `Preview the first ${shown.length} of ${rows.length} rows`
          : `Preview ${plural(rows.length, 'row')}`}
      </summary>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Row</th>
              {sheet.columns.map((column) => (
                <th key={column.position} scope="col">
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.number}>
                <td>{row.number}</td>
                {row.cells.map((cell, i) => (
                  <td key={i}>{cellText(cell)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
