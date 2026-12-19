export interface Match {
  score: number
  /** Positions in the text that matched, for highlighting. */
  indices: number[]
}

const BOUNDARY = /[\s\-_/:.,(·]/

function isWordStart(text: string, index: number): boolean {
  return index === 0 || BOUNDARY.test(text[index - 1] ?? '')
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from }, (_, i) => from + i)
}

/**
 * One query word against the text: a substring if possible, otherwise letters
 * in order. Positions already matched by earlier words count for little, so
 * "go to g" finds the G of "Goals" rather than the G of "Go".
 */
function matchToken(token: string, text: string, taken: ReadonlySet<number>): Match | null {
  let best: Match | null = null
  for (let at = text.indexOf(token); at >= 0; at = text.indexOf(token, at + 1)) {
    const indices = range(at, at + token.length)
    const fresh = !indices.some((index) => taken.has(index))
    const score =
      (fresh ? 60 : 10) + token.length * 4 + (isWordStart(text, at) ? 30 : 0) - Math.min(at, 20)
    if (!best || score > best.score) best = { score, indices }
  }
  if (best) return best

  let score = 0
  let from = 0
  let previous = -2
  const indices: number[] = []
  for (const char of token) {
    // Prefer the next word that starts with this letter, then any later occurrence.
    let found = -1
    for (let i = from; i < text.length; i++) {
      if (text[i] === char && isWordStart(text, i) && !taken.has(i)) {
        found = i
        break
      }
    }
    const next = text.indexOf(char, from)
    if (next >= 0 && (found < 0 || next === previous + 1)) found = next
    if (found < 0) return null

    score += found === previous + 1 ? 6 : isWordStart(text, found) ? 5 : 1
    indices.push(found)
    previous = found
    from = found + 1
  }
  return { score, indices }
}

/**
 * Scores `text` against a query of one or more words, in any order. Each word
 * must match, either as a substring or as letters in order ("gf" finds "Go
 * fundamentals"). Returns null when any word is missing.
 */
export function fuzzyMatch(query: string, text: string): Match | null {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return { score: 0, indices: [] }

  const haystack = text.toLowerCase()
  let score = 0
  const indices = new Set<number>()
  for (const token of tokens) {
    const match = matchToken(token, haystack, indices)
    if (!match) return null
    score += match.score
    for (const index of match.indices) indices.add(index)
  }
  // Shorter texts win ties: "Git" over "Git and GitHub workflow" for "git".
  return { score: score - haystack.length * 0.01, indices: [...indices].toSorted((a, b) => a - b) }
}
