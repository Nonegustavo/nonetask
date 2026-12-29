import { describe, expect, it } from 'vitest'
import type { Entry } from '../../db/types'
import { bulletSign, collapseLines, foldsOver, futureLogMonths, futureMonths, hideDoneLines, insideCounts, indent, isStale, leadingSigns, migratingChildren, migration, nextType, outdent, pageLines, pageOf, parseQuick, quickText, reviewQueue, showsInFuture, stripTypeSign, withLine, writerPlace, writerRange } from './logic'

let seq = 0
const entry = (fields: Partial<Entry> = {}): Entry => ({
  id: `e${++seq}`,
  type: 'task',
  text: 'Ligar para o banco',
  log: 'daily',
  date: '2026-12-13',
  status: 'open',
  order: 0,
  migrationCount: 0,
  updatedAt: 1,
  deleted: 0,
  dirty: 0,
  ...fields,
})

describe('parseQuick', () => {
  it('reads the signs of rapid logging', () => {
    expect(parseQuick('. comprar pão')).toEqual({ type: 'task', text: 'comprar pão' })
    expect(parseQuick('o aniversário da Ana')).toEqual({ type: 'event', text: 'aniversário da Ana' })
    expect(parseQuick('- o pneu está baixo')).toEqual({ type: 'note', text: 'o pneu está baixo' })
    expect(parseQuick('* . pagar o IPVA')).toEqual({ type: 'task', text: 'pagar o IPVA', priority: true })
    expect(parseQuick('! - app de receitas')).toEqual({ type: 'note', text: 'app de receitas', inspiration: true })
  })

  it('makes a task of a line with no sign', () => {
    expect(parseQuick('  responder o e-mail ')).toEqual({ type: 'task', text: 'responder o e-mail' })
  })

  it('needs the space after a sign, so ordinary text stays as it is', () => {
    expect(parseQuick('ok, feito')?.text).toBe('ok, feito')
    expect(parseQuick('-5 kg na balança')?.text).toBe('-5 kg na balança')
    expect(parseQuick('*nota*')?.text).toBe('*nota*')
  })

  it('takes a time at the start', () => {
    expect(parseQuick('o 14:30 dentista')).toEqual({ type: 'event', text: 'dentista', time: '14:30' })
    expect(parseQuick('9h reunião')).toMatchObject({ text: 'reunião', time: '09:00' })
    expect(parseQuick('9h30 reunião')).toMatchObject({ text: 'reunião', time: '09:30' })
    expect(parseQuick('25:00 não é hora')).toMatchObject({ text: '25:00 não é hora' })
    expect(parseQuick('10 pães')).toMatchObject({ text: '10 pães' })
  })

  it('ignores an empty line', () => {
    expect(parseQuick('   ')).toBeUndefined()
    expect(parseQuick('. ')).toBeUndefined()
  })
})

describe('bulletSign', () => {
  it('draws each kind and what became of a task', () => {
    expect(bulletSign({ type: 'task', status: 'open' })).toBe('•')
    expect(bulletSign({ type: 'task', status: 'done' })).toBe('×')
    expect(bulletSign({ type: 'task', status: 'migrated' })).toBe('>')
    expect(bulletSign({ type: 'task', status: 'scheduled' })).toBe('<')
    expect(bulletSign({ type: 'event', status: 'open' })).toBe('◦')
    expect(bulletSign({ type: 'event', status: 'done' })).toBe('⊗')
    expect(bulletSign({ type: 'note', status: 'open' })).toBe('–')
  })
})

describe('pageLines', () => {
  it('puts children right after their parent, in order', () => {
    const a = entry({ order: 0 })
    const b = entry({ order: 1 })
    const a2 = entry({ parentId: a.id, order: 1 })
    const a1 = entry({ parentId: a.id, order: 0 })
    expect(pageLines([b, a2, a, a1]).map((l) => [l.entry.id, l.depth])).toEqual([
      [a.id, 0],
      [a1.id, 1],
      [a2.id, 1],
      [b.id, 0],
    ])
  })

  it('shows a bullet whose parent is gone at the top, and survives a loop', () => {
    const orphan = entry({ parentId: 'gone' })
    const x = entry({ id: 'x', parentId: 'y' })
    const y = entry({ id: 'y', parentId: 'x' })
    expect(pageLines([orphan, x, y]).map((l) => l.entry.id).sort()).toEqual([orphan.id, 'x', 'y'].sort())
  })
})

describe('hideDoneLines', () => {
  it('leaves done tasks and events off, but keeps a done one with something open under it', () => {
    const done = entry({ order: 0, status: 'done' })
    const open = entry({ order: 1 })
    const doneEvent = entry({ order: 2, type: 'event', status: 'done' })
    const parent = entry({ order: 3, status: 'done' })
    const child = entry({ parentId: parent.id, order: 0 })
    const doneParent = entry({ order: 4, status: 'done' })
    const doneChild = entry({ parentId: doneParent.id, order: 0, status: 'done' })
    const note = entry({ order: 5, type: 'note', status: 'done' })
    const lines = hideDoneLines(pageLines([done, open, doneEvent, parent, child, doneParent, doneChild, note]))
    expect(lines.map((l) => l.entry.id)).toEqual([open.id, parent.id, child.id, note.id])
  })
})

describe('withLine', () => {
  const ids = (lines: { entry: Entry }[]) => lines.map((line) => line.entry.id)

  it('brings back a line put away under folded bullets, with the ones it hangs under and nothing else', () => {
    const first = entry({ order: 0 })
    const trip = entry({ order: 1, collapsed: true })
    const tickets = entry({ parentId: trip.id, order: 0, collapsed: true })
    const seat = entry({ parentId: tickets.id, order: 0 })
    const hotel = entry({ parentId: trip.id, order: 1 })
    const last = entry({ order: 2 })
    const all = pageLines([first, trip, tickets, seat, hotel, last])
    const shown = collapseLines(all)
    expect(ids(shown)).toEqual([first.id, trip.id, last.id])
    expect(ids(withLine(all, shown, seat.id))).toEqual([first.id, trip.id, tickets.id, seat.id, last.id])
    expect(ids(withLine(all, shown, hotel.id))).toEqual([first.id, trip.id, hotel.id, last.id])
  })

  it('brings what hangs under it along, unless it is folded itself', () => {
    const house = entry({ order: 0, collapsed: true })
    const list = entry({ parentId: house.id, order: 0 })
    const bread = entry({ parentId: list.id, order: 0 })
    const fruit = entry({ parentId: list.id, order: 1, collapsed: true })
    const apple = entry({ parentId: fruit.id, order: 0 })
    const other = entry({ parentId: house.id, order: 1 })
    const all = pageLines([house, list, bread, fruit, apple, other])
    expect(ids(withLine(all, collapseLines(all), list.id))).toEqual([house.id, list.id, bread.id, fruit.id])
    expect(ids(withLine(all, collapseLines(all), fruit.id))).toEqual([house.id, list.id, fruit.id])
  })

  it('leaves the page as it is when the line already shows, is not there or none is asked for', () => {
    const open = entry({ order: 0 })
    const folded = entry({ order: 1, collapsed: true })
    const under = entry({ parentId: folded.id, order: 0 })
    const all = pageLines([open, folded, under])
    const shown = collapseLines(all)
    for (const id of [open.id, 'outra', undefined]) expect(withLine(all, shown, id)).toBe(shown)
  })
})

describe('foldsOver', () => {
  const trip = entry({ order: 0, collapsed: true })
  const tickets = entry({ parentId: trip.id, order: 0 })
  const seat = entry({ parentId: tickets.id, order: 0, collapsed: true })
  const window = entry({ parentId: seat.id, order: 0 })
  const lines = pageLines([trip, tickets, seat, window, entry({ order: 1 })])

  it('names the folded bullets to open for what is written under one to show', () => {
    expect(foldsOver(lines, seat.id)).toEqual([seat.id, trip.id])
    expect(foldsOver(lines, tickets.id)).toEqual([trip.id])
    // At the top level there is nothing over it.
    expect(foldsOver(lines, undefined)).toEqual([])
  })

  it('leaves folded what is over the line asked for, which shows with its own lines', () => {
    expect(foldsOver(lines, tickets.id, tickets.id)).toEqual([])
    expect(foldsOver(lines, seat.id, tickets.id)).toEqual([seat.id])
    // Written beside it, under what it hangs from, it wouldn't show.
    expect(foldsOver(lines, trip.id, tickets.id)).toEqual([trip.id])
  })
})

describe('pageOf', () => {
  it('says the page a bullet is on, the older future log being its month\'s list', () => {
    expect(pageOf(entry({ date: '2026-12-13' }))).toEqual({ log: 'daily', date: '2026-12-13' })
    expect(pageOf(entry({ log: 'monthly', date: undefined, month: '2026-11' }))).toEqual({ log: 'monthly', month: '2026-11' })
    expect(pageOf(entry({ log: 'future', date: undefined, month: '2027-02' }))).toEqual({ log: 'monthly', month: '2027-02' })
    expect(pageOf(entry({ log: 'collection', date: undefined, collection: 'c1' }))).toEqual({ log: 'collection', collection: 'c1' })
  })
})

describe('hideDoneLines with the line asked for', () => {
  const ids = (lines: { entry: Entry }[]) => lines.map((line) => line.entry.id)
  const open = entry({ order: 0 })
  const done = entry({ order: 1, status: 'done' })
  const note = entry({ parentId: done.id, order: 0, type: 'note' })
  const step = entry({ parentId: done.id, order: 1, status: 'done' })
  const detail = entry({ parentId: step.id, order: 0, type: 'note' })
  const other = entry({ order: 2, status: 'done' })
  const all = pageLines([open, done, note, step, detail, other])

  it('shows it as if it were not done, with its notes and the ones it hangs under, and nothing else that is done', () => {
    expect(ids(hideDoneLines(all))).toEqual([open.id])
    expect(ids(hideDoneLines(all, done.id))).toEqual([open.id, done.id, note.id])
    expect(ids(hideDoneLines(all, step.id))).toEqual([open.id, done.id, note.id, step.id, detail.id])
    expect(ids(hideDoneLines(all, note.id))).toEqual([open.id, done.id, note.id])
    expect(ids(hideDoneLines(all, open.id))).toEqual([open.id])
  })
})

describe('hideDoneLines with cancelled bullets', () => {
  it('leaves cancelled tasks off with the done ones, and what hangs under them', () => {
    const cancelled = entry({ order: 0, status: 'cancelled' })
    const note = entry({ parentId: cancelled.id, order: 0, type: 'note' })
    const open = entry({ order: 1 })
    const lines = hideDoneLines(pageLines([cancelled, note, open]))
    expect(lines.map((l) => l.entry.id)).toEqual([open.id])
  })

  it('keeps a cancelled task with an open task under it', () => {
    const cancelled = entry({ order: 0, status: 'cancelled' })
    const open = entry({ parentId: cancelled.id, order: 0 })
    const lines = hideDoneLines(pageLines([cancelled, open]))
    expect(lines.map((l) => l.entry.id)).toEqual([cancelled.id, open.id])
  })

  it('still shows migrated and scheduled bullets', () => {
    const migrated = entry({ order: 0, status: 'migrated' })
    const scheduled = entry({ order: 1, status: 'scheduled' })
    const lines = hideDoneLines(pageLines([migrated, scheduled]))
    expect(lines.map((l) => l.entry.id)).toEqual([migrated.id, scheduled.id])
  })
})

describe('hideDoneLines under a done bullet', () => {
  it('hides the notes and done tasks under a done task with it', () => {
    const done = entry({ order: 0, status: 'done' })
    const note = entry({ parentId: done.id, order: 0, type: 'note' })
    const deeper = entry({ parentId: note.id, order: 0, type: 'note' })
    const doneChild = entry({ parentId: done.id, order: 1, status: 'done' })
    const open = entry({ order: 1 })
    const lines = hideDoneLines(pageLines([done, note, deeper, doneChild, open]))
    expect(lines.map((l) => l.entry.id)).toEqual([open.id])
  })

  it('keeps a done bullet with an open task under it, and its notes with it', () => {
    const done = entry({ order: 0, status: 'done' })
    const note = entry({ parentId: done.id, order: 0, type: 'note' })
    const middle = entry({ parentId: done.id, order: 1, status: 'done' })
    const open = entry({ parentId: middle.id, order: 0 })
    const lines = hideDoneLines(pageLines([done, note, middle, open]))
    expect(lines.map((l) => l.entry.id)).toEqual([done.id, note.id, middle.id, open.id])
  })
})

describe('leadingSigns', () => {
  it('takes the signs typed at the start, once each has its space', () => {
    expect(leadingSigns('- ')).toEqual({ type: 'note', marks: [], rest: '' })
    expect(leadingSigns('* o festa')).toEqual({ type: 'event', marks: ['*'], rest: 'festa' })
    expect(leadingSigns('-')).toBeUndefined()
    expect(leadingSigns('-5 kg')).toBeUndefined()
    expect(leadingSigns('ontem')).toBeUndefined()
  })

  it('leaves a second sign of kind in the text, and any when the line already took one', () => {
    expect(leadingSigns('- o pneu')).toEqual({ type: 'note', marks: [], rest: 'o pneu' })
    expect(leadingSigns('o pneu', [], false)).toBeUndefined()
    expect(leadingSigns('* o pneu', [], false)).toEqual({ marks: ['*'], rest: 'o pneu' })
  })
})

describe('parseQuick without reading', () => {
  it('can leave the signs and the time as text', () => {
    expect(parseQuick('- o pneu', 'task', [], { signs: false })).toEqual({ type: 'task', text: '- o pneu' })
    expect(parseQuick('14h dentista', 'event', [], { time: false })).toEqual({ type: 'event', text: '14h dentista' })
  })
})

describe('writerPlace', () => {
  const a = entry({ order: 0 })
  const a1 = entry({ parentId: a.id, order: 0 })
  const a2 = entry({ parentId: a.id, order: 1 })
  const b = entry({ order: 1 })
  const lines = pageLines([a, a1, a2, b])

  it('hangs between one square under the line above and the depth of the line under it', () => {
    expect(writerRange(lines, 0)).toEqual({ least: 0, most: 0 })
    expect(writerRange(lines, 1)).toEqual({ least: 1, most: 1 })
    expect(writerRange(lines, 3)).toEqual({ least: 0, most: 2 })
    expect(writerRange(lines, 4)).toEqual({ least: 0, most: 1 })
  })

  it('finds the parent and the sibling it goes after', () => {
    expect(writerPlace(lines, 0, 3)).toEqual({ depth: 0 })
    expect(writerPlace(lines, 1, 0)).toEqual({ depth: 1, parentId: a.id })
    expect(writerPlace(lines, 3, 1)).toEqual({ depth: 1, parentId: a.id, afterId: a2.id })
    expect(writerPlace(lines, 3, 2)).toEqual({ depth: 2, parentId: a2.id })
    expect(writerPlace(lines, 3, 0)).toEqual({ depth: 0, afterId: a.id })
    expect(writerPlace(lines, 9, 0)).toEqual({ depth: 0, afterId: b.id })
  })
})

describe('indent and outdent', () => {
  it('puts a bullet under the one above and takes it back out after its parent', () => {
    const a = entry({ order: 0 })
    const b = entry({ order: 1 })
    const c = entry({ order: 2 })
    expect(indent([a, b, c], a.id)).toBeUndefined()
    const move = indent([a, b, c], b.id)
    expect(move).toEqual({ id: b.id, parentId: a.id, order: 0 })

    const nested = { ...b, parentId: a.id, order: 0 }
    expect(outdent([a, nested, c], nested.id)).toEqual([
      { id: b.id, parentId: undefined, order: 1 },
      { id: c.id, parentId: undefined, order: 2 },
    ])
    expect(outdent([a, nested, c], a.id)).toBeUndefined()
  })
})

describe('migration', () => {
  it('copies the task to the new page and marks the old one', () => {
    const first = entry({ priority: true, time: '08:00' })
    const { copy, original } = migration(first, { log: 'daily', date: '2026-12-14' }, 3)
    expect(copy).toEqual({
      type: 'task',
      text: first.text,
      priority: true,
      time: '08:00',
      log: 'daily',
      date: '2026-12-14',
      status: 'open',
      order: 3,
      originId: first.id,
      migratedFromId: first.id,
      migrationCount: 1,
    })
    expect(original).toEqual({ status: 'migrated', movedTo: { log: 'daily', date: '2026-12-14' } })
  })

  it('keeps where the task began over several migrations, and counts them', () => {
    const second = entry({ originId: 'first', migratedFromId: 'first', migrationCount: 1 })
    const { copy } = migration(second, { log: 'monthly', month: '2027-01' }, 0)
    expect(copy).toMatchObject({ originId: 'first', migratedFromId: second.id, migrationCount: 2, log: 'monthly', month: '2027-01' })
    expect(copy).not.toHaveProperty('date')
  })

  it('marks a task sent to the future log as scheduled', () => {
    expect(migration(entry(), { log: 'future', month: '2027-03' }, 0).original).toEqual({ status: 'scheduled', movedTo: { log: 'monthly', month: '2027-03' } })
  })

  it('marks a task sent to a collection with <, saying which', () => {
    expect(migration(entry(), { log: 'collection', collection: 'c1' }, 0).original).toEqual({ status: 'scheduled', movedTo: { log: 'collection', collection: 'c1' } })
  })

  it('takes along the bullets under it that still matter, all the way down, in order', () => {
    const parent = entry({ id: 'p' })
    const note = entry({ id: 'n', type: 'note', parentId: 'p', order: 1 })
    const task = entry({ id: 't', parentId: 'p', order: 0 })
    const done = entry({ id: 'd', parentId: 'p', order: 2, status: 'done' })
    const deep = entry({ id: 'g', type: 'note', parentId: 't', order: 0 })
    const other = entry({ id: 'o' })
    expect(migratingChildren([parent, note, task, done, deep, other], 'p').map((e) => e.id)).toEqual(['t', 'g', 'n'])
  })

  it('keeps what is attached on the copy', () => {
    const attached = entry({ attach: [{ kind: 'link', url: 'https://example.com' }, { kind: 'day', date: '2026-12-20' }] })
    expect(migration(attached, { log: 'daily', date: '2026-12-15' }, 0).copy.attach).toEqual(attached.attach)
  })

  it('keeps the link to the NoneNote note on the copy', () => {
    const sent = entry({ note: { id: 'nota-1', title: 'Viagem' } })
    expect(migration(sent, { log: 'daily', date: '2026-12-15' }, 0).copy.note).toEqual({ id: 'nota-1', title: 'Viagem' })
    expect(migration(entry(), { log: 'daily', date: '2026-12-15' }, 0).copy.note).toBeUndefined()
  })
})

describe('isStale', () => {
  it('flags an open task carried along many times', () => {
    expect(isStale(entry({ migrationCount: 3 }), 3)).toBe(true)
    expect(isStale(entry({ migrationCount: 2 }), 3)).toBe(false)
    expect(isStale(entry({ migrationCount: 5, status: 'done' }), 3)).toBe(false)
  })
})

describe('reviewQueue', () => {
  it('lists what is left from earlier days and months; what the older future log kept counts as its month', () => {
    const today = '2026-12-13'
    const yesterday = entry({ date: '2026-12-12' })
    const lastWeek = entry({ date: '2026-12-06' })
    const todays = entry({ date: today })
    const doneBefore = entry({ date: '2026-12-10', status: 'done' })
    const eventBefore = entry({ date: '2026-12-10', type: 'event' })
    const november = entry({ log: 'monthly', date: undefined, month: '2026-11' })
    const december = entry({ log: 'monthly', date: undefined, month: '2026-12' })
    const futureNow = entry({ log: 'future', date: undefined, month: '2026-12', type: 'event' })
    const futureLater = entry({ log: 'future', date: undefined, month: '2027-02' })
    const futurePast = entry({ log: 'future', date: undefined, month: '2026-10' })
    const deleted = entry({ date: '2026-12-01', deleted: 1 })

    const queue = reviewQueue(
      [yesterday, lastWeek, todays, doneBefore, eventBefore, november, december, futureNow, futureLater, futurePast, deleted],
      today,
    )
    expect(queue.map((i) => [i.entry.id, i.kind])).toEqual([
      [futurePast.id, 'month'],
      [november.id, 'month'],
      [lastWeek.id, 'day'],
      [yesterday.id, 'day'],
    ])
  })

  it('leaves out repeating bullets and their copies: a new one comes on its own', () => {
    const source = entry({ date: '2026-12-10', repeat: { every: 'day', from: '2026-12-10' } })
    const copy = entry({ date: '2026-12-12', seriesId: source.id })
    expect(reviewQueue([source, copy], '2026-12-13')).toEqual([])
  })
})

describe('futureMonths', () => {
  it('starts after this month and crosses the year', () => {
    expect(futureMonths('2026-12', 3)).toEqual(['2027-01', '2027-02', '2027-03'])
  })
})

describe('quickText', () => {
  it('writes back what parseQuick reads', () => {
    for (const line of ['* o 14:30 Dentista', '- Ideia solta', '! Livro novo', 'Comprar pão']) {
      expect(quickText(parseQuick(line)!)).toBe(line)
    }
  })
})

describe('the kind picked beside the writing line', () => {
  it('is the kind of a line without a sign', () => {
    expect(parseQuick('Dentista', 'event')).toMatchObject({ type: 'event', text: 'Dentista' })
    expect(parseQuick('- Dentista', 'event')).toMatchObject({ type: 'note', text: 'Dentista' })
  })
  it('goes tarefa, evento, nota and back', () => {
    expect(nextType('task')).toBe('event')
    expect(nextType('event')).toBe('note')
    expect(nextType('note')).toBe('task')
  })
  it('takes the typed sign of the kind out, keeping the others', () => {
    expect(stripTypeSign('o 14h Dentista')).toBe('14h Dentista')
    expect(stripTypeSign('* o Dentista')).toBe('* Dentista')
    expect(stripTypeSign('Dentista')).toBe('Dentista')
    expect(stripTypeSign('ok')).toBe('ok')
  })
})

describe('signifiers in rapid logging', () => {
  it('reads the symbols added in Ajustes before the text, one character each (an emoji too)', () => {
    expect(parseQuick('? Ver com o banco', 'task', ['?'])).toEqual({ type: 'task', text: 'Ver com o banco', marks: ['?'] })
    expect(parseQuick('* ❤️ o 19h Jantar', 'task', ['❤️'])).toEqual({ type: 'event', text: 'Jantar', priority: true, marks: ['❤️'], time: '19:00' })
    // Not added: plain text.
    expect(parseQuick('? Ver com o banco')).toEqual({ type: 'task', text: '? Ver com o banco' })
    expect(stripTypeSign('? o Jantar', ['?'])).toBe('? Jantar')
  })

  it('writes them back for editing', () => {
    expect(quickText({ type: 'event', text: 'Jantar', priority: true, marks: ['❤️'], time: '19:00' })).toBe('* ❤️ o 19:00 Jantar')
  })
})

describe('collapseLines', () => {
  it('puts away everything under a folded bullet and counts what hangs under each one', () => {
    const trip = entry({ order: 0, collapsed: true })
    const bag = entry({ parentId: trip.id, order: 0 })
    const coat = entry({ parentId: bag.id, order: 0 })
    const other = entry({ order: 1 })
    const lines = pageLines([trip, bag, coat, other])
    expect(collapseLines(lines).map((l) => l.entry.id)).toEqual([trip.id, other.id])
    const counts = insideCounts(lines)
    expect(counts.get(trip.id)).toBe(2)
    expect(counts.get(bag.id)).toBe(1)
    expect(counts.has(other.id)).toBe(false)
  })
})


describe('futureLogMonths', () => {
  it('starts at the current month and goes 12 ahead', () => {
    const months = futureLogMonths('2030-12')
    expect(months).toHaveLength(13)
    expect(months[0]).toBe('2030-12')
    expect(months[1]).toBe('2031-01')
    expect(months.at(-1)).toBe('2031-12')
  })
})

describe('showsInFuture', () => {
  it('shows only the days after today, and not a bullet left out of the calendar', () => {
    expect(showsInFuture(entry({ date: '2030-12-21' }), '2030-12-22')).toBe(false)
    expect(showsInFuture(entry({ date: '2030-12-22' }), '2030-12-22')).toBe(false)
    expect(showsInFuture(entry({ date: '2030-12-23' }), '2030-12-22')).toBe(true)
    expect(showsInFuture(entry({ date: '2031-02-01' }), '2030-12-22')).toBe(true)
    expect(showsInFuture(entry({ date: '2030-12-23', offCalendar: true }), '2030-12-22')).toBe(false)
  })
})
