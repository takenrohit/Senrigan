import { FileSpreadsheet } from 'lucide-react'
import { useEffect } from 'react'
import { navigate, parseHash, useLocation } from '../../app/router.ts'
import { accountStore, useAccount } from '../../data/cloud/account.ts'
import { cpImport } from '../cp/cpImport.ts'
import styles from './FileDrop.module.css'
import { importSession, useImportSession } from './session.ts'

function carriesFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes('Files') ?? false
}

/** The signed-in CP page imports dropped files as problem lists. */
function forCp(): boolean {
  return (
    parseHash(window.location.hash).route === 'cp' &&
    accountStore.getState().state.status === 'signedIn'
  )
}

/** Accepts a spreadsheet dropped anywhere in the window and opens it for review. */
export function FileDrop() {
  const { route } = useLocation()
  const dragging = useImportSession((state) => state.dragging)
  const signedIn = useAccount(({ state }) => state.status === 'signedIn')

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
      // On the CP page, a spreadsheet is a list of problems to import there.
      if (forCp()) {
        void cpImport.getState().open(file)
        return
      }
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
        {route === 'cp' && signedIn ? 'Drop to import problem lists' : 'Drop to import'}
      </div>
    </div>
  )
}
