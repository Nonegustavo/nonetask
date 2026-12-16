import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { NoneTaskDB } from '../../db/schema'
import type { Entry } from '../../db/types'
import { addAudio, addDrawing, attachTo, detach, libraryOrder, linkName, normalizeUrl } from './store'

let n = 0
const fresh = () => new NoneTaskDB(`attachments-${n++}`)
const open: NoneTaskDB[] = []
afterEach(async () => {
  for (const database of open.splice(0)) await database.delete()
})

const entry = (id: string): Entry => ({ id, type: 'task', text: 'Ler', status: 'open', log: 'daily', date: '2026-12-16', order: 0, migrationCount: 0, updatedAt: 1, deleted: 0, dirty: 0 })

describe('attachments', () => {
  it('adds an attachment once and takes it off', async () => {
    const database = fresh()
    open.push(database)
    await database.entries.put(entry('a'))
    await attachTo('a', { kind: 'link', url: 'https://exemplo.com/' }, database)
    await attachTo('a', { kind: 'link', url: 'https://exemplo.com/' }, database)
    await attachTo('a', { kind: 'day', date: '2026-12-18' }, database)
    expect((await database.entries.get('a'))?.attach).toEqual([
      { kind: 'link', url: 'https://exemplo.com/' },
      { kind: 'day', date: '2026-12-18' },
    ])
    await detach('a', 0, database)
    await detach('a', 0, database)
    expect((await database.entries.get('a'))?.attach).toBeUndefined()
  })

  it('keeps an audio file for the next sync, and refuses types the storage does not take', async () => {
    const database = fresh()
    open.push(database)
    const media = await addAudio(new Blob(['x'], { type: 'audio/webm;codecs=opus' }), 'Ideia', 12.4, database)
    expect(media).toMatchObject({ kind: 'audio', mime: 'audio/webm', seconds: 12, name: 'Ideia' })
    expect((await database.blobs.get(media.id))?.upload).toBe(1)
    await expect(addAudio(new Blob(['x'], { type: 'video/mp4' }), undefined, undefined, database)).rejects.toThrow()
  })

  it('lists the newest first and leaves deleted ones out', async () => {
    const database = fresh()
    open.push(database)
    const first = await addDrawing({ strokes: [] }, database)
    const rows = libraryOrder([{ ...first, updatedAt: 1 }, { ...first, id: 'b', updatedAt: 2 }, { ...first, id: 'c', deleted: 1 }])
    expect(rows.map((r) => r.id)).toEqual(['b', first.id])
  })

  it('reads links as typed', () => {
    expect(normalizeUrl('exemplo.com/livro')).toBe('https://exemplo.com/livro')
    expect(normalizeUrl('http://a.b')).toBe('http://a.b/')
    expect(normalizeUrl('javascript:alert(1)')).toBeUndefined()
    expect(normalizeUrl('não é link')).toBeUndefined()
    expect(linkName({ url: 'https://www.exemplo.com/x' })).toBe('exemplo.com')
  })
})
