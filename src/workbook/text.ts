import type { Cell } from './types.ts'

/** Lowercase, single-spaced and trimmed: the form used to compare values. */
export function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim()
}

/** A short, human-readable rendering of a cell. */
export function cellText(cell: Cell | null | undefined): string {
  if (!cell) return ''
  switch (cell.kind) {
    case 'text':
      return cell.value
    case 'number':
      return cell.percent ? `${Math.round(cell.value * 100)}%` : String(cell.value)
    case 'boolean':
      return cell.value ? 'Yes' : 'No'
    case 'date':
      return cell.value
  }
}

/** Splits "A, B (x, y); C" on commas and semicolons that are not inside brackets. */
export function splitList(text: string): string[] {
  const items: string[] = []
  let depth = 0
  let current = ''

  for (const char of text) {
    if (char === '(' || char === '[') depth++
    if ((char === ')' || char === ']') && depth > 0) depth--
    if ((char === ',' || char === ';') && depth === 0) {
      items.push(current)
      current = ''
    } else {
      current += char
    }
  }
  items.push(current)

  return items.map((item) => item.trim()).filter(Boolean)
}

export function columnLetter(index: number): string {
  let letters = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters
  }
  return letters
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
