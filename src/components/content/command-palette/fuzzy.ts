/**
 * Small fuzzy matcher for the command palette (no dependency on cmdk/fuse).
 *
 * Ranking, best first:
 *   1. exact match of the whole text
 *   2. prefix of the text
 *   3. contiguous match starting at a word boundary ("jazz" in "Smooth Jazz")
 *   4. contiguous match anywhere
 *   5. subsequence ("mscj" in "Music › Jazz"), scored by word-boundary hits
 *      and runs of consecutive characters, minus a small penalty for gaps
 *
 * Matching is case- and accent-insensitive; `indices` point into the
 * original string so the UI can highlight the matched characters.
 */

export interface FuzzyMatch {
  score: number
  /** Matched character positions in the original text, ascending. */
  indices: number[]
}

interface Normalized {
  text: string
  /** normalized index → original index */
  map: number[]
}

const COMBINING = /[\u0300-\u036f]/g

/** Lower-cased, accent-free copy of `value` with a map back to the original. */
export function normalize(value: string): Normalized {
  let text = ""
  const map: number[] = []
  let index = 0
  for (const char of value) {
    const folded = char.normalize("NFD").replace(COMBINING, "").toLowerCase()
    for (const piece of folded) {
      text += piece
      map.push(index)
    }
    index += char.length
  }
  return { text, map }
}

const isWordChar = (char: string | undefined) => !!char && /[\p{L}\p{N}]/u.test(char)

/** True when position `i` of `text` starts a word. */
function isBoundary(text: string, original: string, map: number[], i: number) {
  if (i === 0) return true
  const prev = text[i - 1]
  if (!isWordChar(prev)) return true
  // camelCase / PascalCase in the original ("NestFeed").
  const o = original[map[i]]
  const op = original[map[i - 1]]
  return !!o && !!op && o !== o.toLowerCase() && op === op.toLowerCase()
}

const CONTIGUOUS_BASE = 1000

function contiguous(q: string, n: Normalized, original: string): FuzzyMatch | null {
  let best: FuzzyMatch | null = null
  let from = n.text.indexOf(q)
  while (from !== -1) {
    let score = CONTIGUOUS_BASE - Math.min(from, 100)
    if (from === 0) score += 300
    if (isBoundary(n.text, original, n.map, from)) score += 200
    if (from === 0 && q.length === n.text.length) score += 1000
    // Prefer shorter texts among equally good matches.
    score -= Math.min(n.text.length - q.length, 50) * 0.5
    if (!best || score > best.score) {
      const indices: number[] = []
      for (let i = from; i < from + q.length; i++) indices.push(n.map[i])
      best = { score, indices: [...new Set(indices)] }
    }
    from = n.text.indexOf(q, from + 1)
  }
  return best
}

const BOUNDARY_BONUS = 12
const CONSECUTIVE_BONUS = 10
const FIRST_CHAR_BONUS = 8
const GAP_PENALTY = 1
const MAX_DP = 256

/**
 * Best-scoring subsequence alignment (dynamic programming over query × text).
 * Returns null when the query is not a subsequence or the alignment is so
 * scattered that it is more noise than match.
 */
function subsequence(q: string, n: Normalized, original: string): FuzzyMatch | null {
  const t = n.text
  const m = q.length
  const len = Math.min(t.length, MAX_DP)
  if (m === 0 || m > len) return null

  const NEG = -Infinity
  // score[i][j]: best score with q[i] matched at t[j]; back[i][j]: previous j.
  const score: Float64Array[] = []
  const back: Int32Array[] = []
  const boundary: boolean[] = []
  for (let j = 0; j < len; j++) boundary.push(isBoundary(t, original, n.map, j))

  for (let i = 0; i < m; i++) {
    const row = new Float64Array(len).fill(NEG)
    const prevRow = i > 0 ? score[i - 1] : null
    const backRow = new Int32Array(len).fill(-1)
    // Running best of prevRow[k] + GAP_PENALTY * k over k < j - 1, so the gap
    // penalty (j - k - 1) can be applied in O(1).
    let runBest = NEG
    let runK = -1
    for (let j = i; j < len; j++) {
      if (prevRow && j - 2 >= 0 && prevRow[j - 2] !== NEG) {
        const candidate = prevRow[j - 2] + GAP_PENALTY * (j - 2)
        if (candidate > runBest) {
          runBest = candidate
          runK = j - 2
        }
      }
      if (t[j] !== q[i]) continue
      const bonus = (boundary[j] ? BOUNDARY_BONUS : 0) + 1
      if (!prevRow) {
        row[j] = bonus + (j === 0 ? FIRST_CHAR_BONUS : 0) - Math.min(j, 20) * 0.5
        continue
      }
      let best = NEG
      let from = -1
      if (j - 1 >= 0 && prevRow[j - 1] !== NEG) {
        best = prevRow[j - 1] + CONSECUTIVE_BONUS
        from = j - 1
      }
      if (runK !== -1) {
        const gapped = runBest - GAP_PENALTY * (j - 1)
        if (gapped > best) {
          best = gapped
          from = runK
        }
      }
      if (from === -1) continue
      row[j] = best + bonus
      backRow[j] = from
    }
    score.push(row)
    back.push(backRow)
  }

  const last = score[m - 1]
  let end = -1
  for (let j = 0; j < len; j++) if (last[j] !== NEG && (end === -1 || last[j] > last[end])) end = j
  if (end === -1) return null

  const positions: number[] = []
  for (let i = m - 1, j = end; i >= 0; i--) {
    positions.push(j)
    j = back[i][j]
  }
  positions.reverse()

  // Reject alignments where most query characters land mid-word far apart
  // ("ae" matching "lAtE nightmarE"): require each char to be a boundary or
  // adjacent to the previous match, except for 1 in 3 stragglers.
  let loose = 0
  for (let k = 0; k < positions.length; k++) {
    const p = positions[k]
    if (boundary[p] || (k > 0 && positions[k - 1] === p - 1)) continue
    loose++
  }
  if (loose > Math.floor(m / 3)) return null

  return {
    score: last[end],
    indices: [...new Set(positions.map((p) => n.map[p]))]
  }
}

/** Matches `query` against `text`. Empty query matches everything with score 0. */
export function fuzzyMatch(query: string, text: string): FuzzyMatch | null {
  const q = normalize(query.trim().replace(/\s+/g, " ")).text
  if (!q) return { score: 0, indices: [] }
  const n = normalize(text)
  return contiguous(q, n, text) ?? subsequence(q.replace(/ /g, ""), n, text)
}

export interface Field {
  text: string
  /** Multiplier for this field's score (name 1, secondary text lower). */
  weight?: number
}

export interface FieldsMatch {
  score: number
  /** Highlight positions per field index. */
  indices: number[][]
}

/**
 * Scores an item described by several fields. The whole query is tried
 * against each field first; failing that, every space-separated token must
 * match some field ("music jazz" finds "Jazz" whose path is "Music › Jazz").
 */
export function matchFields(query: string, fields: Field[]): FieldsMatch | null {
  const trimmed = query.trim()
  const indices = fields.map((): number[] => [])
  if (!trimmed) return { score: 0, indices }

  let best: { score: number; field: number; match: FuzzyMatch } | null = null
  fields.forEach((field, i) => {
    const match = fuzzyMatch(trimmed, field.text)
    if (!match) return
    const score = match.score * (field.weight ?? 1)
    if (!best || score > best.score) best = { score, field: i, match }
  })
  if (best) {
    indices[best.field] = best.match.indices
    return { score: best.score, indices }
  }

  const tokens = trimmed.split(/\s+/)
  if (tokens.length < 2) return null
  let total = 0
  for (const token of tokens) {
    let tokenBest: { score: number; field: number; match: FuzzyMatch } | null = null
    fields.forEach((field, i) => {
      const match = fuzzyMatch(token, field.text)
      if (!match) return
      const score = match.score * (field.weight ?? 1)
      if (!tokenBest || score > tokenBest.score) tokenBest = { score, field: i, match }
    })
    if (!tokenBest) return null
    total += tokenBest.score
    indices[tokenBest.field] = [...new Set([...indices[tokenBest.field], ...tokenBest.match.indices])].sort(
      (a, b) => a - b
    )
  }
  // Multi-token matches rank below a single good whole-query match.
  return { score: total / tokens.length - 50, indices }
}

/** Splits `text` into plain / highlighted runs for rendering. */
export function highlightRuns(text: string, indices: readonly number[]) {
  const runs: { text: string; match: boolean }[] = []
  if (!indices.length) return [{ text, match: false }]
  const set = new Set(indices)
  let current = ""
  let currentMatch = false
  for (let i = 0; i < text.length; i++) {
    const match = set.has(i)
    if (i > 0 && match !== currentMatch) {
      runs.push({ text: current, match: currentMatch })
      current = ""
    }
    currentMatch = match
    current += text[i]
  }
  if (current) runs.push({ text: current, match: currentMatch })
  return runs
}
