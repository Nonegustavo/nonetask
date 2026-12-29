import { fold } from '../../lib/fold'

/** One word of a search, folded. */
export interface Word {
  text: string
  /** "#livro": only the lines tagged with it, not those where it is part of a word. */
  tag?: true
  /** "14:30", "14h", "9h30": also a bullet's time, by how its "HH:mm" starts. */
  starts?: string
}

const TIME = /^(\d{1,2})(?::(\d{0,2})|h(\d{0,2}))$/
/** What people put around words without meaning it: "viagem", (viagem), viagem, */
const AROUND = /^["“”'‘’(]+|["“”'‘’),;]+$/g

/** The words typed, each to be found anywhere in a line. A # alone is still a tag being typed: no word yet. */
export function readWords(query: string): Word[] {
  return fold(query)
    .split(/\s+/)
    .map((word) => word.replace(AROUND, ''))
    .filter((word) => word && word !== '#')
    .map((word): Word => {
      if (word.startsWith('#')) return { text: word.slice(1), tag: true }
      const time = TIME.exec(word)
      const minutes = time?.[2] ?? time?.[3] ?? ''
      if (time && Number(time[1]) < 24 && (minutes.length < 2 || Number(minutes) < 60)) return { text: word, starts: `${time[1].padStart(2, '0')}:${minutes}` }
      return { text: word }
    })
}

/** The tag being typed at the end of the query ("reunião #tra" → "tra", folded); undefined when its end isn't one. */
export function typingTag(query: string): string | undefined {
  const last = /(?:^|\s)#(\S*)$/.exec(query)
  return last ? fold(last[1]) : undefined
}

/** The query with the tag being typed at its end written whole. */
export const withTag = (query: string, tag: string): string => query.replace(/(^|\s)#\S*$/, `$1#${tag} `)
