/**
 * What was dictated, as lines to write: one per sentence and per line break, without the full stop at
 * the end (a bullet is short); a question or an exclamation keeps its sign.
 */
export function dictatedLines(text: string): string[] {
  return text
    .split(/\n+|(?<=[.!?…])\s+/)
    .map((line) => line.replace(/\s+/g, ' ').trim().replace(/(?<![.])\.$/, ''))
    .filter(Boolean)
}
