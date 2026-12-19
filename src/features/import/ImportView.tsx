import { useEffect } from 'react'
import { Page } from '../../ui/Page.tsx'
import { DropZone } from './DropZone.tsx'
import { Review } from './Review.tsx'
import { loadReader, useImportSession } from './session.ts'
import { SourceList } from './SourceList.tsx'

interface ImportViewProps {
  /** Where to go once an import has been saved. */
  onImported?: () => void
}

export function ImportView({ onImported = () => {} }: ImportViewProps) {
  const session = useImportSession((state) => state.session)

  useEffect(() => {
    void loadReader()
  }, [])

  return (
    <Page
      title="Import"
      description="Senrigan reads every sheet and suggests what to create from it. Files never leave your browser."
    >
      {session.status === 'review' ? (
        <Review
          key={session.fileName}
          fileName={session.fileName}
          analysis={session.analysis}
          kinds={session.kinds}
          onImported={onImported}
        />
      ) : (
        <>
          <DropZone />
          <SourceList />
        </>
      )}
    </Page>
  )
}
