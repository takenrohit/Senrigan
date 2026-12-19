import { FileSpreadsheet } from 'lucide-react'
import { useEffect } from 'react'
import { navigate, useLocation } from '../../app/router.ts'
import styles from './FileDrop.module.css'
import { importSession, useImportSession } from './session.ts'

function carriesFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes('Files') ?? false
}

/** Accepts a spreadsheet dropped anywhere in the window and opens it for review. */
export function FileDrop() {
  const { route } = useLocation()
  const dragging = useImportSession((state) => state.dragging)

  useEffect(() => {
    const { setDragging, open } = importSession.getState()
    // dragenter and dragleave fire for every child element crossed.
    let depth = 0

    const onEnter = (event: DragEvent) => {
      if (!carriesFiles(event)) return
      depth++
      setDragging(true)
    }
    const onOver = (event: DragEvent) => {
      if (!carriesFiles(event)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    }
    const onLeave = (event: DragEvent) => {
      if (!carriesFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const onDrop = (event: DragEvent) => {
      if (!carriesFiles(event)) return
      event.preventDefault()
      depth = 0
      setDragging(false)
      const file = event.dataTransfer?.files[0]
      if (!file) return
      void open(file)
      navigate('import')
    }

    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  // The import page highlights its own drop zone instead.
  if (!dragging || route === 'import') return null

  return (
    <div className={styles.overlay} aria-hidden="true">
      <div className={styles.card}>
        <FileSpreadsheet size={22} strokeWidth={1.5} />
        Drop to import
      </div>
    </div>
  )
}
