import type { Collection } from '../../db/types'

/** Kept on this device only: which collection was open last, for the computer's screen to open on it. */
const KEY = 'nonetask:last-collection'

export function rememberCollection(id: string): void {
  try {
    localStorage.setItem(KEY, id)
  } catch {
    // It opens on the first one instead.
  }
}

export function lastCollection(): string | undefined {
  try {
    return localStorage.getItem(KEY) ?? undefined
  } catch {
    return undefined
  }
}

/** The collection the screen opens on: the last one open while it is still there, else the first of the list. */
export function openingCollection(collections: Pick<Collection, 'id' | 'archived'>[], last: string | undefined): string | undefined {
  if (last && collections.some((c) => c.id === last)) return last
  return collections.find((c) => !c.archived)?.id
}
