/*
 * The palette follows the WAI-ARIA combobox pattern, whose results are a
 * styled listbox of options. A native <select> can't take that styling.
 */
/* oxlint-disable jsx-a11y/prefer-tag-over-role */
import { Search } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { navigate } from '../../app/router.ts'
import { useApp } from '../../data/store.ts'
import { useToday } from '../../lib/useToday.ts'
import { ACCEPTED_EXTENSIONS, importSession } from '../import/session.ts'
import styles from './CommandPalette.module.css'
import { buildCommands, search, type Command } from './commands.ts'
import { paletteStore, usePalette } from './paletteStore.ts'

/** Ctrl+K (⌘K on a Mac) opens a searchable list of pages, actions, goals and tasks. */
export function CommandPalette() {
  const open = usePalette((state) => state.open)
  const dialog = useRef<HTMLDialogElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        paletteStore.getState().toggle()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) element.showModal()
    if (!open && element.open) element.close()
  }, [open])

  /** Closes right away, so focus is back on the page before a command runs. */
  function close() {
    dialog.current?.close()
    paletteStore.getState().setOpen(false)
  }

  return (
    <>
      {/* Escape closes a modal dialog natively; the click handler only catches backdrop clicks. */}
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-label="Command palette"
        onClose={() => paletteStore.getState().setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) close()
        }}
      >
        {open && <Palette close={close} openFile={() => fileInput.current?.click()} />}
      </dialog>
      <input
        ref={fileInput}
        type="file"
        accept={ACCEPTED_EXTENSIONS.join(',')}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          void importSession.getState().open(file)
          navigate('import')
        }}
      />
    </>
  )
}

interface PaletteProps {
  close(): void
  openFile(): void
}

/**
 * The combobox pattern: focus stays in the search box and the arrow keys move
 * the highlighted option, announced through aria-activedescendant.
 */
function Palette({ close, openFile }: PaletteProps) {
  const app = useApp((state) => state)
  const today = useToday()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listId = useId()

  const commands = useMemo(() => buildCommands(app, today, openFile), [app, today, openFile])
  const sections = useMemo(() => search(commands, query), [commands, query])
  const flat = sections.flatMap((section) => section.items.map((item) => item.command))
  const selected = Math.min(active, flat.length - 1)
  const current = flat[selected]
  const optionId = (position: number) => `${listId}-${position}`
  const offsets = sections.map((_, i) =>
    sections.slice(0, i).reduce((sum, section) => sum + section.items.length, 0),
  )

  useEffect(() => {
    document.getElementById(optionId(selected))?.scrollIntoView({ block: 'nearest' })
  })

  function run(command: Command | undefined, reveal: boolean) {
    if (!command) return
    close()
    if (reveal && command.reveal) command.reveal()
    else command.run()
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (flat.length === 0) return
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive((selected + step + flat.length) % flat.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      run(current, event.shiftKey)
    }
  }

  return (
    <div className={styles.panel}>
      <div className={styles.search}>
        <Search className={styles.searchIcon} size={16} aria-hidden="true" />
        <input
          className={styles.input}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={current ? optionId(selected) : undefined}
          aria-label="Search tasks, goals and actions"
          placeholder="Search tasks, goals and actions"
          value={query}
          spellCheck={false}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
        />
        <kbd>Esc</kbd>
      </div>

      <div id={listId} className={styles.results} role="listbox" aria-label="Results">
        {sections.length === 0 && <p className={styles.empty}>Nothing matches “{query}”.</p>}
        {sections.map((section, s) => (
          <div key={section.name} role="group" aria-label={section.name} className={styles.section}>
            <div className={styles.sectionName} aria-hidden="true">
              {section.name}
            </div>
            {section.items.map(({ command, indices }, i) => {
              const position = (offsets[s] ?? 0) + i
              const Icon = command.icon
              return (
                // Keys are handled by the search box; options only need the pointer.
                // oxlint-disable-next-line jsx-a11y/click-events-have-key-events
                <div
                  key={command.id}
                  id={optionId(position)}
                  role="option"
                  tabIndex={-1}
                  aria-selected={position === selected}
                  className={styles.option}
                  onPointerMove={() => {
                    if (position !== selected) setActive(position)
                  }}
                  onClick={(event) => run(command, event.shiftKey)}
                >
                  <Icon className={styles.icon} size={15} aria-hidden="true" />
                  <span className={styles.title}>
                    <Highlight text={command.title} indices={indices} />
                  </span>
                  {command.hint && <span className={styles.hint}>{command.hint}</span>}
                </div>
              )
            })}
          </div>
        ))}
      </div>

      <footer className={styles.footer} aria-hidden="true">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> to move
        </span>
        {current && (
          <span>
            <kbd>↵</kbd> to {current.verb}
          </span>
        )}
        {current?.reveal && (
          <span>
            <kbd>Shift</kbd>
            <kbd>↵</kbd> to show in list
          </span>
        )}
      </footer>
    </div>
  )
}

function Highlight({ text, indices }: { text: string; indices: number[] }) {
  if (indices.length === 0) return text
  const marked = new Set(indices)
  const parts: { text: string; marked: boolean }[] = []
  for (let i = 0; i < text.length; i++) {
    const isMarked = marked.has(i)
    const last = parts.at(-1)
    if (last && last.marked === isMarked) last.text += text[i]
    else parts.push({ text: text[i] ?? '', marked: isMarked })
  }
  return parts.map((part, i) => (part.marked ? <mark key={i}>{part.text}</mark> : part.text))
}
