/** Lower case and without accents, so "reuniao" finds "Reunião". */
export const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

/**
 * `fold`, with where each letter of it is in the text (`at[i]`; `at[folded.length]` is the text's end): what
 * was found in the folded text can then be marked on the text as it is written.
 */
export function foldMap(text: string): { folded: string; at: number[] } {
  let folded = ''
  const at: number[] = []
  let from = 0
  for (const char of text) {
    const piece = fold(char)
    for (let i = 0; i < piece.length; i++) at.push(from)
    folded += piece
    from += char.length
  }
  at.push(text.length)
  return { folded, at }
}
