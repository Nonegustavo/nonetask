import type { Collection, Entry, EntryType } from '../../db/types'
import { byOrder } from '../journal/logic'

/** A bullet a model starts a collection with, and the ones under it. */
export interface Seed {
  type: EntryType
  text: string
  priority?: boolean
  inspiration?: boolean
  marks?: string[]
  attach?: Entry['attach']
  children?: Seed[]
}

/** What a new collection takes from a model. */
export interface CollectionModel {
  /** The model's name, which the new collection is called unless renamed. */
  title: string
  hint?: string
  kind?: 'tracker'
  habits?: string[]
  cover?: Collection['cover']
  entries?: Seed[]
}

const task = (text: string): Seed => ({ type: 'task', text })

/** The app's own models, as the Bullet Journal suggests collections. */
export const BUILT_IN: (CollectionModel & { key: string; about: string })[] = [
  { key: 'livros', title: 'Livros lidos', about: 'Um livro por linha', hint: 'Título — autor' },
  {
    key: 'viagem',
    title: 'Viagem',
    about: 'O que resolver e levar',
    hint: 'Algo para resolver ou levar',
    entries: ['Passagens', 'Hospedagem', 'Documentos', 'Seguro viagem', 'Roteiro', 'Mala'].map(task),
  },
  { key: 'habitos', title: 'Hábitos', about: 'Rastreador do mês', kind: 'tracker', hint: 'Uma observação sobre o mês' },
  { key: 'filmes', title: 'Filmes e séries', about: 'Para ver e já vistos', hint: 'Título — onde ver' },
]

/**
 * A collection marked as a model, as a model: its hint, habits, cover and bullets, each open again
 * (done, cancelled and migrated ones too), without the marks of the tracker.
 */
export function modelOf(collection: Collection, entries: Entry[]): CollectionModel {
  const alive = entries.filter((e) => !e.deleted && e.collection === collection.id)
  const seeds = (parentId: string | undefined): Seed[] =>
    alive
      .filter((e) => (e.parentId ?? undefined) === parentId)
      .sort(byOrder)
      .map((e) => ({
        type: e.type,
        text: e.text,
        ...(e.priority && { priority: true }),
        ...(e.inspiration && { inspiration: true }),
        ...(e.marks?.length && { marks: e.marks }),
        ...(e.attach?.length && { attach: e.attach }),
        ...(alive.some((c) => c.parentId === e.id) && { children: seeds(e.id) }),
      }))
  // Bullets whose parent is gone hang at the top.
  const ids = new Set(alive.map((e) => e.id))
  const top = alive.filter((e) => e.parentId && !ids.has(e.parentId))
  return {
    title: collection.title,
    ...(collection.hint && { hint: collection.hint }),
    ...(collection.kind && { kind: collection.kind }),
    ...(collection.habits?.length && { habits: collection.habits.map((h) => h.name) }),
    ...(collection.cover && { cover: collection.cover }),
    entries: [...seeds(undefined), ...top.sort(byOrder).map((e) => ({ type: e.type, text: e.text }))],
  }
}
