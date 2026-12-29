import { describe, expect, it } from 'vitest'
import type { Collection, Entry, Media, Reflection } from '../../db/types'
import { shiftDay } from '../../lib/dates'
import { migration } from '../journal/logic'
import { repeatCopy } from '../journal/repeat'
import { NO_FILTERS, type Filters } from './filters'
import { buildIndex, find, look, tagsInUse, type Found, type SearchRows } from './search'

const today = '2026-12-28' // segunda
const base = { updatedAt: 1, deleted: 0 as const, dirty: 0 as const }
let seq = 0
const entry = (fields: Partial<Entry> = {}): Entry => ({ id: `e${++seq}`, type: 'task', text: 'Ligar para o banco', log: 'daily', date: today, status: 'open', order: 0, migrationCount: 0, ...base, ...fields })
const inMonth = (month: string, fields: Partial<Entry> = {}) => entry({ log: 'monthly', date: undefined, month, ...fields })
const inCollection = (collection: string, fields: Partial<Entry> = {}) => entry({ log: 'collection', date: undefined, collection, ...fields })
const reflection = (page: { date: string } | { month: string }, text: string): Reflection => ({ id: 'date' in page ? `day:${page.date}` : `month:${page.month}`, ...page, text, ...base })
const collection = (id: string, title: string, fields: Partial<Collection> = {}): Collection => ({ id, title, order: 0, ...base, ...fields })
const media = (id: string, fields: Partial<Media>): Media => ({ id, kind: 'audio', ...base, ...fields })
/** The copy of a repeating bullet written on a day. */
const copyOn = (source: Entry, day: string, fields: Partial<Entry> = {}): Entry => ({ ...repeatCopy(source, day, 0), ...base, ...fields })
/** A bullet carried to a page: the old one marked, and its copy. */
const carry = (from: Entry, id: string, to: Parameters<typeof migration>[1], fields: Partial<Entry> = {}): [Entry, Entry] => {
  const { copy, original } = migration(from, to, 0)
  return [{ ...from, ...original }, { ...copy, id, ...base, updatedAt: from.updatedAt + 1, ...fields }]
}

const index = (rows: Partial<SearchRows>) => buildIndex({ entries: [], reflections: [], collections: [], media: [], ...rows })
const ask = (rows: Partial<SearchRows>, query: string, filters: Partial<Filters> = {}, kept?: Found['shown']) => find(index(rows), query, { ...NO_FILTERS, ...filters }, today, kept)
/** Each group with the ids of its results, in order. */
const ids = (found: Found) => found.groups.map(({ key, results }) => [key, ...results.map((r) => (r.kind === 'entry' ? r.entry.id : r.reflection.id))])
const only = (found: Found) => {
  const result = found.groups[0].results[0]
  if (result.kind !== 'entry') throw new Error('not a bullet')
  return result
}

describe('what it finds', () => {
  it('wants every word, anywhere in a line, in any order, accents and case aside', () => {
    const entries = [entry({ id: 'a', text: 'Reunião com a Ana' }), entry({ id: 'b', text: 'Reunião do **condomínio**', order: 1 })]
    expect(ids(ask({ entries }, 'reuniao'))).toEqual([['ahead', 'a', 'b']])
    expect(ids(ask({ entries }, 'ana REUN'))).toEqual([['ahead', 'a']])
    expect(ids(ask({ entries }, 'condominio'))).toEqual([['ahead', 'b']])
    expect(ask({ entries }, '  ').count).toBe(0)
  })

  it('takes a word with # for a tag', () => {
    const entries = [entry({ id: 'a', text: 'ler #Livro hoje' }), entry({ id: 'b', text: 'livraria', order: 1 }), entry({ id: 'c', text: '#livros da estante', order: 2 })]
    expect(ids(ask({ entries }, '#livro'))).toEqual([['ahead', 'a']])
    expect(ids(ask({ entries }, 'livr'))).toEqual([['ahead', 'a', 'b', 'c']])
  })

  it('finds a bullet by its time', () => {
    const entries = [entry({ id: 'a', text: 'Dentista', time: '14:30' }), entry({ id: 'b', text: 'Comprar 14 ovos', order: 1 }), entry({ id: 'c', text: 'Padaria', time: '09:00', order: 2 })]
    expect(ids(ask({ entries }, '14:30'))).toEqual([['ahead', 'a']])
    expect(ids(ask({ entries }, '14h'))).toEqual([['ahead', 'a']])
    expect(ids(ask({ entries }, '14'))).toEqual([['ahead', 'b']])
    expect(ids(ask({ entries }, '9h padaria'))).toEqual([['ahead', 'c']])
  })

  it('finds a bullet by what is attached to it: a link, a name, the words of an audio', () => {
    const files = [media('m1', { name: 'orçamento', transcript: 'A bateria do carro aguenta até março' }), media('m2', { transcript: 'segredo', deleted: 1 })]
    const entries = [
      entry({ id: 'a', text: 'Oficina', attach: [{ kind: 'media', id: 'm1' }, { kind: 'media', id: 'm2' }] }),
      entry({ id: 'b', text: 'Ver depois', order: 1, attach: [{ kind: 'link', url: 'https://www.exemplo.com/S%C3%A3o_Paulo', label: 'Roteiro' }] }),
    ]
    const of = (query: string) => ids(ask({ entries, media: files }, query))
    expect(of('bateria')).toEqual([['ahead', 'a']])
    expect(of('oficina orcamento')).toEqual([['ahead', 'a']])
    expect(of('roteiro')).toEqual([['ahead', 'b']])
    expect(of('sao_paulo')).toEqual([['ahead', 'b']])
    expect(of('segredo')).toEqual([])
    expect(of('www')).toEqual([])
  })

  it('leaves out what was deleted, and the bullets of a deleted collection', () => {
    const entries = [entry({ deleted: 1 }), inCollection('gone')]
    expect(ask({ entries, collections: [collection('gone', 'x', { deleted: 1 })], reflections: [{ ...reflection({ date: today }, 'banco'), deleted: 1 }] }, 'banco').count).toBe(0)
  })
})

describe('where each result goes', () => {
  it('puts today and what comes first, the nearest first; then the collections; then the months gone by, the latest first', () => {
    const entries = [
      entry({ id: 'far', date: '2027-02-10' }),
      inMonth('2027-02', { id: 'feb' }),
      entry({ id: 'tomorrow', date: '2026-12-29' }),
      inMonth('2026-12', { id: 'this month' }),
      entry({ id: 'today 2', order: 2 }),
      entry({ id: 'today 1', order: 1 }),
      inCollection('b', { id: 'in b' }),
      inCollection('a', { id: 'in a' }),
      entry({ id: 'old', date: '2025-12-30' }),
      entry({ id: 'nov 2', date: '2026-11-02' }),
      inMonth('2026-11', { id: 'nov list' }),
      entry({ id: 'nov 20', date: '2026-11-20' }),
      entry({ id: 'yesterday', date: '2026-12-27' }),
    ]
    const collections = [collection('a', 'Primeira', { order: 0 }), collection('b', 'Segunda', { order: 1 })]
    const reflections = [
      reflection({ date: today }, 'banco'),
      reflection({ month: '2026-12' }, 'banco'),
      reflection({ month: '2026-11' }, 'banco'),
      reflection({ date: '2026-11-20' }, 'banco'),
    ]
    expect(ids(ask({ entries, collections, reflections }, 'banco'))).toEqual([
      ['ahead', 'today 1', 'today 2', `day:${today}`, 'this month', 'month:2026-12', 'tomorrow', 'feb', 'far'],
      ['collections', 'in a', 'in b'],
      ['2026-12', 'yesterday'],
      ['2026-11', 'nov list', 'month:2026-11', 'nov 20', 'day:2026-11-20', 'nov 2'],
      ['2025-12', 'old'],
    ])
  })

  it('keeps the order of the page, each bullet after the one it hangs under', () => {
    const entries = [
      entry({ id: 'second', order: 1 }),
      entry({ id: 'child 2', order: 1, parentId: 'first' }),
      entry({ id: 'child 1', order: 0, parentId: 'first' }),
      entry({ id: 'first', order: 0 }),
    ]
    expect(ids(ask({ entries }, 'banco'))).toEqual([['ahead', 'first', 'child 1', 'child 2', 'second']])
  })
})

describe('a bullet migrated', () => {
  const [first, second] = carry(entry({ id: 'first', date: '2026-12-10', text: 'Trocar o filtro' }), 'second', { log: 'daily', date: '2026-12-12' })
  const [secondMoved, third] = carry(second, 'third', { log: 'monthly', month: '2027-01' })
  const entries = [first, secondMoved, third]

  it('is one result, on the last page it went to, with the others behind it', () => {
    const found = ask({ entries }, 'filtro')
    expect(found.count).toBe(1)
    expect(only(found).entry.id).toBe('third')
    expect(only(found).others.map((e) => e.id)).toEqual(['second', 'first'])
  })

  it('counts among the others only the copies that have the words', () => {
    const changed = [first, secondMoved, { ...third, text: 'Trocar o filtro da cafeteira' }]
    expect(only(ask({ entries: changed }, 'cafeteira')).others).toEqual([])
    expect(only(ask({ entries: changed }, 'filtro')).others).toHaveLength(2)
  })

  it('shows the last page it went to for a note too, which stays written where it was', () => {
    const [note] = carry(entry({ id: 'note', type: 'note', date: '2026-12-10' }), 'copy', { log: 'collection', collection: 'c' })
    const [, copy] = carry(entry({ id: 'note', type: 'note', date: '2026-12-10' }), 'copy', { log: 'collection', collection: 'c' })
    const found = ask({ entries: [{ ...note, status: 'open' }, copy], collections: [collection('c', 'Casa')] }, 'banco')
    expect(only(found).entry.id).toBe('copy')
  })

  it('keeps apart the same words written on different days', () => {
    expect(ask({ entries: [entry({ date: '2026-12-10' }), entry({ date: '2026-12-11' })] }, 'banco').count).toBe(2)
  })
})

describe('a bullet that repeats', () => {
  // Toda segunda, desde 30/11.
  const source = entry({ id: 's', text: 'Lavar o carro', date: '2026-11-30', status: 'done', repeat: { every: 'week', from: '2026-11-30' } })
  const past = [copyOn(source, '2026-12-07', { status: 'done' }), copyOn(source, '2026-12-14'), copyOn(source, '2026-12-21', { status: 'done' })]

  it('is one result, by today, with the next day and the ones gone by behind it', () => {
    const { entry: shown, others, source: from } = only(ask({ entries: [source, ...past, copyOn(source, today)] }, 'carro'))
    expect(shown.id).toBe(`s~${today}`)
    expect(others.map((e) => e.date)).toEqual(['2027-01-04', '2026-12-21', '2026-12-14', '2026-12-07', '2026-11-30'])
    expect(from?.id).toBe('s')
  })

  it('shows today even before the day is opened and the copy written', () => {
    const { entry: shown, others } = only(ask({ entries: [source, ...past] }, 'carro'))
    expect(shown).toMatchObject({ id: `s~${today}`, date: today, updatedAt: 0, status: 'open' })
    expect(others[0].date).toBe('2027-01-04')
  })

  it('shows the nearest day ahead when today is not one of them, and does not bring back one deleted', () => {
    const entries = [source, ...past, copyOn(source, today, { deleted: 1 }), copyOn(source, '2027-01-04', { deleted: 1 })]
    const { entry: shown, others } = only(ask({ entries }, 'carro'))
    expect(shown.date).toBe('2027-01-11')
    expect(others.map((e) => e.date)).toEqual(['2026-12-21', '2026-12-14', '2026-12-07', '2026-11-30'])
  })

  it('shows the last day gone by when it stopped', () => {
    const ended = { ...source, repeat: { ...source.repeat!, until: '2026-12-22' } }
    const { entry: shown, others } = only(ask({ entries: [ended, ...past] }, 'carro'))
    expect(shown.date).toBe('2026-12-21')
    expect(others).toHaveLength(3)
  })

  it('goes on when its first bullet was deleted alone, by what the next ones say', () => {
    const alone = { ...source, deleted: 1 as const, repeat: { ...source.repeat!, keepsGoing: true as const, look: { type: 'task' as const, text: 'Lavar o carro e a moto' } } }
    expect(only(ask({ entries: [alone] }, 'moto')).entry.text).toBe('Lavar o carro e a moto')
  })

  it('takes a day of it carried to another page as the same thing', () => {
    const [left, carried] = carry(copyOn(source, '2026-12-21'), 'carried', { log: 'daily', date: '2026-12-23' })
    const found = ask({ entries: [source, left, carried, copyOn(source, today)] }, 'carro')
    expect(found.count).toBe(1)
    expect(only(found).entry.date).toBe(today)
  })

  it('takes a repetition set on a migrated copy as the same thing', () => {
    const [left, carried] = carry(entry({ id: 'x', text: 'Regar', date: '2026-12-01' }), 'y', { log: 'daily', date: '2026-12-20' }, { repeat: { every: 'day', from: '2026-12-20' } })
    expect(ask({ entries: [left, carried, copyOn(carried, '2026-12-21')] }, 'regar').count).toBe(1)
  })

  it('is found in a period ahead, on the first day it falls on there', () => {
    const february = { from: '2027-02-02', to: '2027-02-28' }
    const inFebruary = ask({ entries: [source, ...past] }, 'carro', { period: february })
    expect(only(inFebruary).entry).toMatchObject({ date: '2027-02-08', updatedAt: 0 })
    expect(ask({ entries: [source, ...past] }, '', { period: february }).count).toBe(1)
    // A day of it already written there is that one, and a period too short to have one has none.
    expect(only(ask({ entries: [source, copyOn(source, '2027-02-08', { status: 'done' })] }, 'carro', { period: february })).entry).toMatchObject({ date: '2027-02-08', status: 'done' })
    expect(ask({ entries: [source, ...past] }, 'carro', { period: { from: '2027-02-02', to: '2027-02-07' } }).count).toBe(0)
    const ended = { ...source, repeat: { ...source.repeat!, until: '2027-01-31' } }
    expect(ask({ entries: [ended, ...past] }, 'carro', { period: february }).count).toBe(0)
    // However far.
    expect(only(ask({ entries: [source] }, 'carro', { period: { from: '2029-03-01', to: '2029-03-31' } })).entry.date).toBe('2029-03-05')
  })

  it('is to do once, on its next day, with "Abertas"', () => {
    const open = ask({ entries: [source, ...past, copyOn(source, today, { status: 'done' })] }, '', { on: ['abertas'] })
    expect(open.count).toBe(1)
    expect(only(open).entry.date).toBe('2027-01-04')
  })
})

describe('pages', () => {
  const collections = [
    collection('away', 'Carro antigo', { order: 0, archived: true }),
    collection('car', 'Carro: manutenção', { order: 1 }),
    collection('track', 'Hábitos', { order: 2, kind: 'tracker', habits: [{ id: 'h', name: 'Lavar o carro' }] }),
  ]
  const pages = (query: string, rows: Partial<SearchRows> = {}, filters: Partial<Filters> = {}) =>
    ask({ collections, ...rows }, query, filters).pages.map((p) => (p.kind === 'collection' ? [p.collection.id, p.habit] : p.kind === 'media' ? p.media.id : p.kind === 'day' ? p.date : p.month))

  it('finds the collections by their name, the archived ones after, then the trackers by a habit', () => {
    expect(pages('carro')).toEqual([['car', undefined], ['away', undefined], ['track', 'Lavar o carro']])
    expect(pages('manutencao carro')).toEqual([['car', undefined]])
    expect(pages('habitos')).toEqual([['track', undefined]])
  })

  it('finds the page of a date typed, before anything else', () => {
    expect(pages('15/12')).toEqual(['2026-12-15'])
    expect(pages('novembro', { collections: [collection('n', 'Viagem de novembro')] })).toEqual(['2026-11', ['n', undefined]])
  })

  it('finds an attachment that no bullet has, and leaves the others to their bullets', () => {
    const files = [media('loose', { name: 'nota do carro' }), media('used', { name: 'foto do carro' }), media('unnamed', {})]
    expect(pages('nota', { media: files, entries: [entry({ attach: [{ kind: 'media', id: 'used' }] })] })).toEqual(['loose'])
    expect(pages('foto', { media: files, entries: [entry({ attach: [{ kind: 'media', id: 'used' }] })] })).toEqual([])
  })

  it('shows none with a filter on: a filter asks for bullets and reflections', () => {
    expect(pages('carro', {}, { on: ['notas'] })).toEqual([])
  })
})

describe('filters', () => {
  it('lists without a word typed, and leaves the archived collections for when they are called', () => {
    const collections = [collection('a', 'Casa'), collection('b', 'Velha', { archived: true })]
    const entries = [entry({ id: 'x', priority: true }), inCollection('a', { id: 'y', priority: true }), inCollection('b', { id: 'z', priority: true })]
    expect(ids(ask({ entries, collections }, '', { signs: ['*'] }))).toEqual([['ahead', 'x'], ['collections', 'y']])
    expect(ids(ask({ entries, collections }, 'banco', { signs: ['*'] }))).toEqual([['ahead', 'x'], ['collections', 'y', 'z']])
  })

  it('counts what there would be without them', () => {
    const found = ask({ entries: [entry(), entry({ status: 'done' })], collections: [collection('c', 'Banco')], reflections: [reflection({ date: today }, 'banco')] }, 'banco', { on: ['notas'] })
    expect(found.count).toBe(0)
    expect(found.unfiltered).toBe(4)
  })
})

describe('what is kept while nothing else is asked', () => {
  const open = entry({ id: 'a' })
  it('keeps a task concluded in the list of the open ones, until the search changes', () => {
    const before = ask({ entries: [open] }, '', { on: ['abertas'] })
    const done = { ...open, status: 'done' as const }
    expect(only(ask({ entries: [done] }, '', { on: ['abertas'] }, before.shown)).entry.status).toBe('done')
    expect(ask({ entries: [done] }, '', { on: ['abertas'] }).count).toBe(0)
  })

  it('keeps a bullet where it was when it is carried to another page, and one whose words changed', () => {
    const before = ask({ entries: [open] }, 'banco')
    const [left, carried] = carry(open, 'b', { log: 'daily', date: '2027-01-10' })
    const after = only(ask({ entries: [left, carried] }, 'banco', {}, before.shown))
    expect(after.entry).toMatchObject({ id: 'a', status: 'migrated' })
    expect(after.others.map((e) => e.id)).toEqual(['b'])
    expect(only(ask({ entries: [{ ...open, text: 'Ligar para a padaria' }] }, 'banco', {}, before.shown)).entry.text).toBe('Ligar para a padaria')
  })

  it('keeps the day of a repetition that was still to be written, once it is', () => {
    const source = entry({ id: 's', text: 'Regar', date: '2026-12-01', repeat: { every: 'day', from: '2026-12-01' } })
    const before = ask({ entries: [source] }, 'regar', { on: ['abertas'] })
    const after = only(ask({ entries: [source, copyOn(source, today, { status: 'done' })] }, 'regar', { on: ['abertas'] }, before.shown))
    expect(after.entry).toMatchObject({ date: today, status: 'done' })
  })

  it('lets go of one that was deleted', () => {
    const before = ask({ entries: [open] }, 'banco')
    expect(ask({ entries: [{ ...open, deleted: 1 }] }, 'banco', {}, before.shown).count).toBe(0)
  })
})

describe('one letter wrong', () => {
  const rows = { entries: [entry({ id: 'a', text: 'Consulta na Dentista, às 9' }), entry({ id: 'b', text: 'Reunião #trabalho', order: 1 })] }
  const seen = (query: string, filters: Partial<Filters> = {}) => look(index(rows), query, { ...NO_FILTERS, ...filters }, today)

  it('is allowed only when the words as typed find nothing, saying which one was used', () => {
    const { correction, count, words } = seen('dentsita consulta')
    expect(count).toBe(1)
    expect(correction).toMatchObject({ typed: ['dentsita'], used: ['dentista'] })
    expect(words.map((w) => w.text)).toEqual(['dentista', 'consulta'])
    expect(seen('dentista').correction).toBeUndefined()
    expect(seen('Reuniaum').correction).toBeUndefined()
    expect(seen('Reuniõo').correction?.used).toEqual(['reunião'])
    expect(seen('#trabahlo').correction).toMatchObject({ typed: ['#trabahlo'], used: ['#trabalho'] })
  })

  it('is not tried when each word exists but no line has them all, nor when a filter hides what was found', () => {
    expect(seen('dentista reuniao')).toMatchObject({ count: 0, unfiltered: 0 })
    expect(seen('dentista reuniao').correction).toBeUndefined()
    expect(seen('dentista', { on: ['notas'] }).correction).toBeUndefined()
  })
})

describe('tags', () => {
  const source = entry({ id: 's', text: 'Regar #casa', date: '2026-12-20', repeat: { every: 'day', from: '2026-12-20' } })
  const rows = {
    entries: [source, copyOn(source, '2026-12-21'), copyOn(source, '2026-12-22'), entry({ text: 'Pintar #Casa #carro' })],
    reflections: [reflection({ date: today }, 'dia de #casa')],
    collections: [collection('c', 'Obra #casa')],
  }

  it('counts each as many times as results it finds, the most used first', () => {
    const all = tagsInUse(index(rows))
    expect(all).toEqual([{ tag: 'casa', count: 4 }, { tag: 'carro', count: 1 }])
    expect(ask(rows, '#casa').count).toBe(4)
  })

  it('offers only the ones that start with what is typed after the #, and never the one already whole', () => {
    const typed = (query: string) => look(index(rows), query, NO_FILTERS, today).tags.map((t) => t.tag)
    expect(typed('#')).toEqual(['casa', 'carro'])
    expect(typed('pintar #car')).toEqual(['carro'])
    expect(typed('#casa')).toEqual([])
    expect(typed('casa')).toEqual([])
  })
})

describe('a big journal', () => {
  it('answers each key well within a frame or two', () => {
    const words = ['banco', 'padaria', 'reunião', 'carro', 'livro', 'médico', 'escola', 'viagem', 'conta', 'jardim']
    const entries = Array.from({ length: 10_000 }, (_, i) => entry({ text: `${words[i % 10]} ${words[(i * 7) % 10]} ${i}`, date: shiftDay(today, -(i % 900)), order: i }))
    const big = index({ entries })
    const start = performance.now()
    const found = find(big, 'carro', NO_FILTERS, today)
    expect(found.count).toBeGreaterThan(900)
    expect(performance.now() - start).toBeLessThan(400)
  })
})
