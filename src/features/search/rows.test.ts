import { describe, expect, it } from 'vitest'
import type { Collection, Entry, Media } from '../../db/types'
import { NO_FILTERS } from './filters'
import { readWords } from './query'
import { cutAt } from '../../lib/ranges'
import { againLabel, allDatesKey, carriedWith, datesKey, datesOf, insideOf, pageLine, rowDate, sectionsOf, sectionTitle, shortDate, stopsOf, targetName, targetOf, textOf, underOf, whatBecame, type Said } from './rows'
import { buildIndex, find, type EntryResult } from './search'

const TODAY = '2026-12-18' // uma sexta

let seq = 0
const entry = (fields: Partial<Entry> = {}): Entry => ({
  id: `e${++seq}`,
  type: 'task',
  text: 'Trocar o pneu do carro',
  log: 'daily',
  date: TODAY,
  status: 'open',
  order: seq,
  migrationCount: 0,
  updatedAt: 1,
  deleted: 0,
  dirty: 0,
  ...fields,
})

const index = (entries: Entry[], media: Media[] = [], collections: Collection[] = []) => buildIndex({ entries, media, collections, reflections: [] })
const many = (count: number, fields: Partial<Entry>) => Array.from({ length: count }, () => entry(fields))

describe('sectionsOf', () => {
  const found = (entries: Entry[]) => find(index(entries), 'pneu', NO_FILTERS, TODAY)

  it('shows the first five of what comes, with how many more, before the months', () => {
    const list = found([...many(8, { date: '2026-12-20' }), ...many(7, { date: '2026-11-03' })])
    const { sections, more } = sectionsOf(list, new Set(), 100)
    expect(sections.map(({ key, rows, more }) => [key, rows.length, more])).toEqual([
      ['ahead', 5, 3],
      ['2026-11', 7, 0],
    ])
    expect(more).toBe(0)
    expect(sectionsOf(list, new Set(['ahead']), 100).sections[0]).toMatchObject({ key: 'ahead', more: 0 })
    expect(sectionsOf(list, new Set(['ahead']), 100).sections[0].rows).toHaveLength(8)
  })

  it('shows a group whole when nothing comes after it, or when only one would be left out', () => {
    expect(sectionsOf(found(many(8, { date: '2026-12-20' })), new Set(), 100).sections.map((s) => s.rows.length)).toEqual([8])
    expect(sectionsOf(found([...many(6, { date: '2026-12-20' }), entry({ date: '2026-11-03' })]), new Set(), 100).sections.map((s) => [s.rows.length, s.more])).toEqual([
      [6, 0],
      [1, 0],
    ])
  })

  it('stops at the limit and says how many are left', () => {
    const { sections, more } = sectionsOf(found([...many(8, { date: '2026-11-20' }), ...many(7, { date: '2026-10-03' })]), new Set(), 10)
    expect(sections.map(({ key, rows }) => [key, rows.length])).toEqual([
      ['2026-11', 8],
      ['2026-10', 2],
    ])
    expect(more).toBe(5)
  })
})

describe('targetOf', () => {
  it('leads to the page of each result, at the bullet or at the reflection', () => {
    const day = entry({ date: '2026-12-15' })
    const month = entry({ log: 'monthly', date: undefined, month: '2026-11' })
    const media: Media = { id: 'm1', kind: 'photo', name: 'pneu', updatedAt: 1, deleted: 0, dirty: 0 } as Media
    const reflections = [
      { id: 'day:2026-12-15', date: '2026-12-15', text: 'pneu', updatedAt: 1, deleted: 0 as const, dirty: 0 as const },
      { id: 'month:2026-11', month: '2026-11', text: 'pneu', updatedAt: 1, deleted: 0 as const, dirty: 0 as const },
    ]
    const found = find(buildIndex({ entries: [day, month], reflections, collections: [], media: [media] }), 'pneu', NO_FILTERS, TODAY)
    const targets = [...found.pages, ...found.groups.flatMap((group) => group.results)].map(targetOf)
    expect(targets).toEqual([
      { media },
      { page: { log: 'daily', date: '2026-12-15' }, line: day.id },
      { page: { log: 'daily', date: '2026-12-15' }, line: 'reflexao' },
      { page: { log: 'monthly', month: '2026-11' }, line: month.id },
      { page: { log: 'monthly', month: '2026-11' }, line: 'reflexao' },
    ])
  })
})

describe('the names and the dates of the list', () => {
  it('names the groups, a month of another year with its year', () => {
    expect(sectionTitle('ahead', TODAY)).toBe('Hoje e adiante')
    expect(sectionTitle('2026-11', TODAY)).toBe('novembro')
    expect(sectionTitle('2025-12', TODAY)).toBe('dezembro de 2025')
  })

  it('says the day in a few letters, with the year only when it is far', () => {
    expect(shortDate({ date: TODAY }, TODAY)).toBe('hoje')
    expect(shortDate({ date: '2026-12-19' }, TODAY)).toBe('amanhã')
    expect(shortDate({ date: '2026-12-17' }, TODAY)).toBe('ontem')
    expect(shortDate({ date: '2027-01-04' }, TODAY)).toBe('seg 4 jan')
    expect(shortDate({ date: '2025-12-15' }, TODAY)).toBe('15 dez 2025')
    expect(shortDate({ month: '2026-12' }, TODAY)).toBe('do mês')
    expect(shortDate({ month: '2027-02' }, TODAY)).toBe('fev 2027')
  })

  it("leaves the month out on a result's line where it is already said", () => {
    expect(rowDate({ date: '2026-12-21' }, 'ahead', TODAY)).toBe('seg 21')
    expect(rowDate({ date: '2027-01-04' }, 'ahead', TODAY)).toBe('seg 4 jan')
    expect(rowDate({ date: '2026-12-19' }, 'ahead', TODAY)).toBe('amanhã')
    expect(rowDate({ month: '2027-02' }, 'ahead', TODAY)).toBe('fev 2027')
    expect(rowDate({ date: '2026-11-20' }, '2026-11', TODAY)).toBe('sex 20')
    expect(rowDate({ month: '2026-11' }, '2026-11', TODAY)).toBe('do mês')
    expect(rowDate({}, 'collections', TODAY)).toBe('')
  })
})

describe('whatBecame', () => {
  it('says how each of the other dates went', () => {
    expect(whatBecame(entry({ date: '2026-12-25', seriesId: 's' }), TODAY)).toBe('próxima')
    expect(whatBecame(entry({ status: 'done' }), TODAY)).toBe('feita')
    expect(whatBecame(entry({ type: 'event', status: 'cancelled' }), TODAY)).toBe('cancelado')
    expect(whatBecame(entry({ date: '2026-12-11' }), TODAY)).toBe('não feita')
    expect(whatBecame(entry({}), TODAY)).toBe('a fazer')
    expect(whatBecame(entry({ status: 'migrated', date: '2026-12-11' }), TODAY)).toBe('migrada')
    expect(whatBecame(entry({ log: 'monthly', date: undefined, month: '2026-11' }), TODAY)).toBe('não feita')
    expect(whatBecame(entry({ type: 'note', date: '2026-12-11' }), TODAY)).toBe('')
    expect(whatBecame(entry({ type: 'event', date: '2026-12-11' }), TODAY)).toBe('')
  })
})

describe('the other dates of a result', () => {
  const weekly = entry({ text: 'Lavar o carro', date: '2026-10-05', repeat: { every: 'week', from: '2026-10-05', shift: 'next' }, status: 'done' })
  const days = ['2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']
  const copies = days.map((date) => entry({ id: `${weekly.id}~${date}`, seriesId: weekly.id, text: 'Lavar o carro', date, status: 'done' }))
  const [group] = find(index([weekly, ...copies]), 'carro', NO_FILTERS, TODAY).groups
  const result = group.results[0] as EntryResult

  it('says the rule and how many more there are', () => {
    // The next one (Monday, 21st) is the one that shows; the eight written are the others.
    expect(result.entry.date).toBe('2026-12-21')
    expect(againLabel(result)).toEqual({ rule: 'toda segunda', dates: 'mais 8 datas' })
    expect(againLabel({ others: [entry()] })).toEqual({ dates: 'mais 1 data' })
    expect(againLabel({ others: [] })).toEqual({})
  })

  it('shows the five latest once opened, then all', () => {
    expect(datesOf(result, new Set(), TODAY)).toEqual({ shown: [], more: 0 })
    const opened = datesOf(result, new Set([datesKey(result.key)]), TODAY)
    expect(opened.shown.map((e) => e.date)).toEqual(['2026-11-23', '2026-11-16', '2026-11-09', '2026-11-02', '2026-10-26'])
    expect(opened.more).toBe(3)
    expect(datesOf(result, new Set([datesKey(result.key), allDatesKey(result.key)]), TODAY)).toMatchObject({ more: 0 })
  })

  it('has the next one besides the five', () => {
    const next = entry({ seriesId: 's', date: '2026-12-21' })
    const others = [next, ...copies]
    expect(datesOf({ key: 'k', others }, new Set([datesKey('k')]), TODAY)).toEqual({ shown: others.slice(0, 6), more: 2 })
  })

  it('are among what the arrows go through, right after the result', () => {
    const { sections } = sectionsOf({ pages: [], groups: [{ key: 'ahead', results: [result, { ...result, key: 'outro' }] }] }, new Set(), 100)
    expect(stopsOf(sections, new Set(), TODAY).map((stop) => stop.key)).toEqual([result.key, 'outro'])
    const keys = stopsOf(sections, new Set([datesKey(result.key)]), TODAY).map((stop) => stop.key)
    expect(keys).toHaveLength(7)
    expect(keys[1]).toBe(`${result.key}/${weekly.id}~2026-11-23`)
    expect(keys[6]).toBe('outro')
  })
})

/** The text with [ ] around what is marked. */
const marked = ({ text, found }: Said) => cutAt(text, found).map((piece) => (piece.found ? `[${piece.text}]` : piece.text)).join('')

describe('the line of a result', () => {
  const empty = index([])

  it('is the bullet as it is written, or the stretch of a long one around the word', () => {
    expect(marked(textOf(entry(), readWords('pneu'), empty))).toBe('Trocar o [pneu] do carro')
    const long = entry({ text: `${'Falar com a oficina sobre a revisão, o preço e o prazo. '.repeat(4)}Trocar o pneu também.` })
    const said = textOf(long, readWords('pneu'), empty)
    expect(said.text.length).toBeLessThan(130)
    expect(marked(said)).toContain('[pneu]')
  })

  it('is what a bullet without words carries', () => {
    const photo: Media = { id: 'm1', kind: 'photo', updatedAt: 1, deleted: 0, dirty: 0 } as Media
    const bare = entry({ text: '', attach: [{ kind: 'media', id: 'm1' }, { kind: 'link', url: 'https://www.exemplo.com.br/pneu' }] })
    expect(textOf(bare, [], index([bare], [photo])).text).toBe('Foto, exemplo.com.br')
  })

  it('names the pages', () => {
    const collection = { id: 'c1', title: 'Livros para ler', order: 0, updatedAt: 1, deleted: 0, dirty: 0 } as Collection
    expect(pageLine({ kind: 'day', key: 'd', date: TODAY }, TODAY)).toEqual({ text: 'sexta-feira, 18 de dezembro', kind: 'hoje' })
    expect(pageLine({ kind: 'day', key: 'd', date: '2025-12-15' }, TODAY)).toEqual({ text: 'segunda-feira, 15 de dezembro de 2025', kind: 'dia' })
    expect(pageLine({ kind: 'month', key: 'm', month: '2026-11' }, TODAY)).toEqual({ text: 'novembro de 2026', kind: 'mês' })
    expect(pageLine({ kind: 'collection', key: 'c', collection }, TODAY)).toEqual({ text: 'Livros para ler', kind: 'coleção' })
    expect(pageLine({ kind: 'collection', key: 'c', collection: { ...collection, archived: true } }, TODAY).kind).toBe('arquivada')
  })
})

describe('targetName', () => {
  it('names the page open beside the list', () => {
    const books = { id: 'c1', title: 'Livros para ler', order: 0, updatedAt: 1, deleted: 0, dirty: 0 } as Collection
    const all = index([], [], [books])
    const name = (target: Parameters<typeof targetName>[0]) => targetName(target, all, TODAY)
    expect(name({ page: { log: 'daily', date: TODAY } })).toBe('hoje')
    expect(name({ page: { log: 'daily', date: '2026-11-03' } })).toBe('3 de novembro')
    expect(name({ page: { log: 'daily', date: '2027-01-04' } })).toBe('4 de janeiro de 2027')
    expect(name({ page: { log: 'monthly', month: '2026-11' } })).toBe('novembro de 2026')
    expect(name({ page: { log: 'collection', collection: 'c1' } })).toBe('Livros para ler')
  })
})

describe('what helps to recognise a result', () => {
  const audio: Media = { id: 'm1', kind: 'audio', name: 'Oficina', transcript: 'a bateria do carro aguenta até março', updatedAt: 1, deleted: 0, dirty: 0 } as Media

  it('shows what was said in the audio when the words are only there', () => {
    const said = entry({ text: 'Falar com a oficina', attach: [{ kind: 'media', id: 'm1' }] })
    const all = index([said], [audio])
    expect(carriedWith(said, readWords('bateria'), all)).toEqual([{ in: 'audio', text: audio.transcript }])
    expect(carriedWith(said, readWords('oficina bateria'), all)).toHaveLength(1)
    expect(carriedWith(said, readWords('oficina'), all)).toEqual([])
  })

  it('shows under a result the phrase with the word, the habit, or what kind of reflection it is', () => {
    const said = entry({ text: 'Falar com a oficina', attach: [{ kind: 'media', id: 'm1' }] })
    const all = index([said], [audio])
    const result = { kind: 'entry' as const, key: said.id, entry: said, others: [] }
    expect(underOf(result, readWords('bateria'), all).map((under) => [under.in, marked(under)])).toEqual([['audio', 'a [bateria] do carro aguenta até março']])
    expect(underOf(result, readWords('oficina'), all)).toEqual([])
    const tracker = { id: 'c1', title: 'Hábitos', kind: 'tracker', habits: [{ id: 'h1', name: 'Meditar' }], order: 0, updatedAt: 1, deleted: 0, dirty: 0 } as unknown as Collection
    expect(underOf({ kind: 'collection', key: 'c', collection: tracker, habit: 'Meditar' }, readWords('medit'), all).map(marked)).toEqual(['hábito: [Medit]ar'])
    expect(underOf({ kind: 'media', key: 'm', media: audio }, readWords('bateria'), all).map(marked)).toEqual(['a [bateria] do carro aguenta até março'])
    expect(underOf({ kind: 'media', key: 'm', media: audio }, readWords('oficina'), all)).toEqual([])
    const reflection = { id: 'day:2026-12-15', date: '2026-12-15', text: 'x', updatedAt: 1, deleted: 0 as const, dirty: 0 as const }
    expect(underOf({ kind: 'reflection', key: 'r', reflection }, [], all)[0].text).toBe('reflexão do dia')
  })

  it('says the bullet it hangs under and its collection', () => {
    const trip = entry({ text: '**Viagem** de fim de ano' })
    const seat = entry({ parentId: trip.id })
    const books = { id: 'c1', title: 'Livros para ler', order: 0, updatedAt: 1, deleted: 0, dirty: 0 } as Collection
    const book = entry({ log: 'collection', collection: 'c1', date: undefined })
    const all = index([trip, seat, book], [], [books])
    expect(insideOf(seat, all)).toBe('em Viagem de fim de ano')
    expect(insideOf(book, all)).toBe('em Livros para ler')
    expect(insideOf(trip, all)).toBeUndefined()
  })
})
