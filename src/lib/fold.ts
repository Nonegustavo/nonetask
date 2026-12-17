/** Lower case and without accents, so "reuniao" finds "Reunião". */
export const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
