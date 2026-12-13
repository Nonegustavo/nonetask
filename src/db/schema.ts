import Dexie, { type Table } from 'dexie'
import type { Entry, Reflection, Settings, Synced } from './types'

/** Tables mirrored to the server. Each name doubles as the remote `collection`. */
export const SYNCED_TABLES = ['settings', 'entries', 'reflections'] as const

export type SyncedTableName = (typeof SYNCED_TABLES)[number]

export const isSyncedTable = (name: string): name is SyncedTableName =>
  (SYNCED_TABLES as readonly string[]).includes(name)

/** Local-only key/value rows (sync cursor and the like). */
export interface MetaRow {
  key: string
  value: unknown
}

export const SETTINGS_ID = 'settings'

/** Meta key holding the last server rev this device has pulled. */
export const PULL_CURSOR = 'pullCursor'

export const DEFAULT_SETTINGS: Omit<Settings, keyof Synced> = {
  theme: 'system',
  staleAfter: 3,
}

// Seeded rows use fixed ids and updatedAt 0: every device creates the same rows,
// and any edit synced from another device replaces them.
const seedMeta = { updatedAt: 0, deleted: 0, dirty: 0 } as const

export class NoneTaskDB extends Dexie {
  settings!: Table<Settings, string>
  entries!: Table<Entry, string>
  reflections!: Table<Reflection, string>
  meta!: Table<MetaRow, string>

  constructor(name = 'nonetask') {
    super(name)
    // When adding a synced table, bump the version and delete the pull cursor in
    // the upgrade, so records that newer clients already pushed get pulled again.
    this.version(1).stores({
      settings: 'id, dirty',
      entries: 'id, date, month, log, status, dirty',
      reflections: 'id, dirty',
      meta: 'key',
    })
    // Runs instead of the upgrades when the database is created from scratch.
    this.on('populate', (tx) => {
      tx.table('settings').add({ id: SETTINGS_ID, ...DEFAULT_SETTINGS, ...seedMeta })
    })
  }
}

export const db = new NoneTaskDB()
