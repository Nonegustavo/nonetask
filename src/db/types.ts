import type { VibrationSetting } from '../lib/vibration'
import type { DayKey } from '../lib/dates'
import type { DotSetting } from '../lib/dots'
import type { HolidaySettings } from '../lib/holidays'

export type { DayKey }

/** 'AAAA-MM': a month of the monthly log, or a month of the future log. */
export type MonthKey = string

export interface Synced {
  id: string
  /** Client timestamp (ms) of the last change; the newest change wins on sync. */
  updatedAt: number
  deleted: 0 | 1
  /** 1 while the change hasn't reached the server. */
  dirty: 0 | 1
}

export type Theme = 'system' | 'light' | 'dark'

/** A sign written before a bullet's own (* it matters, ! an idea…), with what it means. */
export interface Signifier {
  symbol: string
  meaning: string
}

/** How the month's calendar is drawn: a line per day, or the weeks as a grid. */
export type CalendarView = 'list' | 'weeks'

export interface Settings extends Synced {
  theme: Theme
  /** From this many migrations on, a task is shown as dragging along. */
  staleAfter: number
  /** The signifiers and what each means; * and ! are always there (their meaning can change). */
  signifiers?: Signifier[]
  calendarView?: CalendarView
  /** Reminders at the time of a bullet (Android app): off, or how many minutes before. Undefined: at the time. */
  reminders?: ReminderSetting
  /** The questions that help the reflection of a day and of a month; off hides them. */
  questions?: QuestionSetting
  /** Which days are holidays besides the national ones (Carnaval, the state's, cities', one's own). */
  holidays?: Partial<HolidaySettings>
  /** Done tasks and events left off the pages (true), or shown, crossed (the default). */
  hideDone?: boolean
  /** The other apps' lines (NoneFit, NoneCash) on the day's page folded into one line (true) or shown. */
  linkedFolded?: boolean
  /** The zen screen (only the day's tasks) shows the other apps' lines too (true), or the NoneTask tasks alone (the default). */
  zenLinked?: boolean
  /** The app's vibrations: on or off, and how strong for each moment (see lib/vibration). */
  vibration?: VibrationSetting
  /** The page's dots: how thick and how strong (see lib/dots); left out, as they always were. */
  dots?: DotSetting
}

export interface ReminderSetting {
  on: boolean
  /** Minutes before the bullet's time. */
  before: number
}

export interface QuestionSetting {
  on: boolean
  /** One question per line; empty uses the app's own list. */
  day?: string[]
  month?: string[]
}

/**
 * How a bullet repeats, kept on the first one (the series' source): every day, on workdays, on some
 * weekdays (0 = Sunday), each month on the source's day, or each year on its day and month. A copy
 * appears on each day it falls on, from `from` on (and up to `until`).
 */
export interface Repeat {
  every: 'day' | 'weekdays' | 'week' | 'month' | 'year'
  /** For 'week': the weekdays, 0 (Sunday) to 6. */
  days?: number[]
  /** The first day copies can appear (the day the repetition was set, or the source's day). */
  from: DayKey
  /** The last day copies can appear ("apagar este e os seguintes" ends the series the day before). */
  until?: DayKey
  /**
   * When the day falls on a weekend or a holiday: on the next workday, or on the one before. Unset,
   * it stays on its day. Not for 'day' and 'weekdays'.
   */
  shift?: 'next' | 'previous'
  /** The series' first bullet was deleted alone ("só este"): the series goes on without it. */
  keepsGoing?: true
  /**
   * What the copies say when it isn't what the first bullet says: the first bullet was changed alone
   * ("só este"), or the days from one on were ("este e os seguintes").
   */
  look?: SeriesLook
}

/** What a bullet of a series says: its kind, text, signs and time. */
export interface SeriesLook {
  type: EntryType
  text: string
  priority?: boolean
  inspiration?: boolean
  marks?: string[]
  time?: string
}

/** The three kinds of bullet: a task (•), an event (○) and a note (–). */
export type EntryType = 'task' | 'event' | 'note'

/**
 * Where a bullet lives: a day's page (`date`), a month's task list (`month`), the future log, the
 * months ahead (`month` too), or a collection, a page about one subject (`collection`).
 */
export type EntryLog = 'daily' | 'monthly' | 'future' | 'collection'

/**
 * What became of a task: still open (•), done (×), migrated to another page (>), scheduled to a month
 * ahead (<), or dropped (struck through). Events and notes stay 'open'.
 */
export type EntryStatus = 'open' | 'done' | 'migrated' | 'scheduled' | 'cancelled'

/** A note of the NoneNote app. */
export interface NoteRef {
  id: string
  title: string
}

/** One bullet. */
export interface Entry extends Synced {
  type: EntryType
  text: string
  log: EntryLog
  /** The day of a daily bullet. */
  date?: DayKey
  /** The month of a monthly or future bullet. */
  month?: MonthKey
  /** The collection of a collection's bullet (its id). */
  collection?: string
  status: EntryStatus
  /** The * sign: it matters. */
  priority?: boolean
  /** The ! sign: an idea worth keeping. */
  inspiration?: boolean
  /** Other signifiers set in Ajustes, by their symbol. */
  marks?: string[]
  /** The NoneNote note this bullet was sent from: its link opens it (the title is the one it had then). */
  note?: NoteRef
  /** "HH:mm", for a reminder or an event's time. */
  time?: string
  /** The bullet this one hangs under, on the same page. */
  parentId?: string
  /** Position among its siblings. */
  order: number
  /** The first bullet of a task that was migrated (copies point back to it). */
  originId?: string
  /** The bullet this one was copied from, in its last migration. */
  migratedFromId?: string
  /** How many times the task was carried to another page. */
  migrationCount: number
  /** When it was done or dropped (ms). */
  closedAt?: number
  /** On the first bullet of a series: how it repeats. */
  repeat?: Repeat
  /** On a copy of a repeating bullet: the id of the series' first bullet. */
  seriesId?: string
}

/**
 * A collection: a page about one subject (a project, a reading list), kept apart from the days and the
 * months, as the Bullet Journal does. Its bullets are entries with `log: 'collection'`.
 */
export interface Collection extends Synced {
  title: string
  /** Position in the index. */
  order: number
}

/** What was written in the review of a day or of a month: id is `day:AAAA-MM-DD` or `month:AAAA-MM`. */
export interface Reflection extends Synced {
  date?: DayKey
  month?: MonthKey
  text: string
  /** The question the text answers, when one was shown. */
  question?: string
}
