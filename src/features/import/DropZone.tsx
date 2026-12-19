import { FileSpreadsheet } from 'lucide-react'
import { useRef } from 'react'
import { Button } from '../../ui/Button.tsx'
import styles from './DropZone.module.css'
import { ACCEPTED_EXTENSIONS, useImportSession } from './session.ts'

export function DropZone() {
  const session = useImportSession((state) => state.session)
  const dragging = useImportSession((state) => state.dragging)
  const open = useImportSession((state) => state.open)
  const input = useRef<HTMLInputElement>(null)
  const reading = session.status === 'reading'

  return (
    <div className={styles.zone} data-active={dragging || undefined} aria-busy={reading}>
      <FileSpreadsheet className={styles.icon} size={28} strokeWidth={1.5} aria-hidden="true" />
      <p className={styles.title}>
        {reading ? `Reading ${session.fileName}…` : 'Drop a spreadsheet anywhere on this page'}
      </p>
      <p className={styles.hint}>
        Excel, OpenDocument or CSV, up to 25 MB. It stays on this device.
      </p>
      <Button disabled={reading} onClick={() => input.current?.click()}>
        Choose a file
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
      {session.status === 'error' && (
        <p className={styles.error} role="alert">
          <strong>{session.fileName}:</strong> {session.message}
        </p>
      )}
    </div>
  )
}
