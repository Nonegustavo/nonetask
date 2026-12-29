/** Whether two words are the same but for one letter: another one, one missing, one too many, or two swapped. */
export function oneOff(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  if (long.length - short.length > 1) return false
  let i = 0
  while (i < short.length && short[i] === long[i]) i++
  if (short.length < long.length) return short.slice(i) === long.slice(i + 1)
  return (
    short.slice(i + 1) === long.slice(i + 1) ||
    (short[i] === long[i + 1] && short[i + 1] === long[i] && short.slice(i + 2) === long.slice(i + 2))
  )
}

/** Shorter words have too many others one letter away. */
const SHORTEST = 4

/** Whether a word is long enough, and made of letters alone, for one of them to be wrong. */
export const mayBeWrong = (word: string): boolean => word.length >= SHORTEST && /^\p{L}+$/u.test(word)

/** A word written somewhere: as it is written (with its accents) and in how many lines. */
export interface Known {
  word: string
  count: number
}

/**
 * The words that `typed` could be with one letter wrong, the likeliest first: the whole words, then the ones it is
 * the start of ("dentsi" for "dentista"); among them, the ones written most.
 */
export function likely(typed: string, known: ReadonlyMap<string, Known>): string[] {
  const whole: [string, number][] = []
  const starts: [string, number][] = []
  const n = typed.length
  for (const [word, { count }] of known) {
    if (word.length < n - 1) continue
    if (oneOff(typed, word)) whole.push([word, count])
    else if (word.length > n && (oneOff(typed, word.slice(0, n)) || oneOff(typed, word.slice(0, n + 1)) || oneOff(typed, word.slice(0, n - 1)))) starts.push([word, count])
  }
  const best = (a: [string, number], b: [string, number]) => b[1] - a[1] || a[0].length - b[0].length || a[0].localeCompare(b[0])
  return [...whole.sort(best), ...starts.sort(best)].map(([word]) => word)
}
