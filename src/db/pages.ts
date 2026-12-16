import type { JournalPage } from '../features/journal/logic'
import { db } from './schema'
import type { Entry } from './types'

/** The rows that may be on a page, read by its index (isOn picks the page's own among them). */
export const pageRows = (page: JournalPage, database = db): Promise<Entry[]> =>
  page.log === 'daily'
    ? database.entries.where('date').equals(page.date).toArray()
    : page.log === 'collection'
      ? database.entries.where('collection').equals(page.collection).toArray()
      : database.entries.where('month').equals(page.month).toArray()
