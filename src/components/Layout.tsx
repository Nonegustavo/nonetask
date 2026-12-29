import { CalendarRange, Library, NotebookPen, RotateCcw, Search, Settings, type LucideIcon } from 'lucide-react'
import { Suspense, useEffect, useRef } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { useReviewCount } from '../db/hooks'
import { db, SETTINGS_ID } from '../db/schema'
import { applyDots } from '../lib/dots'
import { applyTheme } from '../lib/theme'
import { searchOf } from '../features/journal/address'
import { SyncLine } from '../features/settings/SyncLine'
import { purgeTrash } from '../features/trash/store'
import { searchOrigin } from '../features/search/session'
import { useSharedIn } from '../features/share/receive'
import { scrollToTop } from '../lib/motion'
import { ownScroller, scrollScreen } from '../lib/scroll'
import { AppSwitcher } from './AppSwitcher'
import { ToneContext, type Tone } from './tone'
import { cx } from './ui'

interface Section {
  to: string
  label: string
  icon: LucideIcon
  tone: Tone
}

const SECTIONS: Section[] = [
  { to: '/', label: 'Hoje', icon: NotebookPen, tone: 'today' },
  { to: '/revisao', label: 'Revisão', icon: RotateCcw, tone: 'review' },
  { to: '/futuro', label: 'Futuro', icon: CalendarRange, tone: 'future' },
  { to: '/colecoes', label: 'Coleções', icon: Library, tone: 'today' },
  { to: '/ajustes', label: 'Ajustes', icon: Settings, tone: 'settings' },
]

/** The computer's menu, in the order of the family's screens (Folhas 2); Ajustes goes at the bottom. */
const DESK: Section[] = [
  SECTIONS[0],
  SECTIONS[2],
  SECTIONS[3],
  SECTIONS[1],
  { to: '/busca', label: 'Busca', icon: Search, tone: 'today' },
]

/** Screens reached from a section: its place stays lit in a menu that doesn't list them. */
const CHILDREN: Record<string, string> = { '/zen': '/', '/lixeira': '/ajustes', '/anexos': '/ajustes' }

const under = (pathname: string, path: string) => (path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`))

/** Which place of a menu the screen at `pathname` belongs to: its own, else the section it is reached from. `searched`: the search opened it. */
function currentPlace(pathname: string, menu: Section[], searched = false): string | undefined {
  const own = menu.find((section) => under(pathname, section.to))
  if (own) return own.to
  // The page of a month gone by is in no menu: it belongs to the search or, as the search does, to the screen it was opened from.
  if (pathname.startsWith('/mes/') && searched) return currentPlace('/busca', menu)
  if (pathname === '/busca' || pathname.startsWith('/mes/')) return currentPlace(searchOrigin().split('?')[0], menu)
  return CHILDREN[pathname]
}

const toneFor = (pathname: string): Tone => SECTIONS.find((s) => s.to !== '/' && under(pathname, s.to))?.tone ?? 'today'

/** How many bullets wait in the review: `className` puts it on the corner of the icon, or at the end of the name's line. */
function Badge({ count, className }: { count: number; className?: string }) {
  if (count === 0) return null
  return (
    <span className={cx('min-w-4.5 rounded-full bg-accent px-1 text-center font-display text-[10px] leading-4.5 font-bold text-on-accent tabular-nums', className)}>
      {count > 99 ? '99+' : count}
    </span>
  )
}

/**
 * One place of the computer's menu. On a wide window, its icon and its name; on a narrower one the icon alone,
 * the name on hover and for screen readers.
 */
function DeskLink({ section: { to, label, icon: Icon }, active, badge }: { section: Section; active: boolean; badge?: number }) {
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      aria-label={badge ? `${label}, ${badge} para decidir` : label}
      title={to === '/busca' ? `${label} (Ctrl+K)` : label}
      className={cx(
        'flex size-11 shrink-0 items-center justify-center rounded-[10px] transition xl:h-9 xl:w-full xl:justify-start xl:gap-3 xl:px-3',
        active ? 'bg-accent/18 text-accent-ink' : 'text-ink-2 hover:bg-surface hover:text-ink',
      )}
    >
      {/* The count: on the corner of the place when it is an icon alone, at the end of the line when it has its name. */}
      <span className="relative flex shrink-0">
        <Icon size={22} strokeWidth={1.8} className="xl:size-[18px]" />
        {badge !== undefined && <Badge count={badge} className="absolute -top-[15px] -right-[15px] xl:hidden" />}
      </span>
      <span className="hidden truncate text-sm font-medium xl:inline">{label}</span>
      {badge !== undefined && <Badge count={badge} className="ml-auto max-xl:hidden" />}
    </Link>
  )
}

/**
 * The pill of the accent under the open screen's icon on the bottom bar: one for the whole bar (of five places),
 * so it slides from a place to the next. Not there when the screen is in none of them.
 */
function BottomMark({ place }: { place: number }) {
  if (place < 0) return null
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute top-2 left-0 flex w-1/5 justify-center transition-transform duration-[220ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
      style={{ transform: `translateX(${place * 100}%)` }}
    >
      <span className="h-7 w-12 rounded-full bg-accent/18" />
    </span>
  )
}

/**
 * The theme of the settings (light, dark or the device's), on the page. Only once they are read: before
 * that, the one index.html put there from the last time stays (no flash of the other theme).
 */
export function useTheme() {
  const theme = useLiveQuery(async () => (await db.settings.get(SETTINGS_ID))?.theme ?? 'system', [], null)
  useEffect(() => {
    if (theme) applyTheme(theme)
  }, [theme])
  // The page's dots as chosen in Ajustes > Aparência.
  const dots = useLiveQuery(async () => JSON.stringify((await db.settings.get(SETTINGS_ID))?.dots ?? {}), [], null)
  useEffect(() => {
    if (dots !== null) applyDots(JSON.parse(dots))
  }, [dots])
}

export function Layout() {
  useTheme()
  // What has been in the trash for 30 days goes for good, once each time the app opens.
  useEffect(() => {
    void purgeTrash()
  }, [])
  // In the Android app, what another app shares here becomes a bullet of today.
  useSharedIn()
  const { pathname, search } = useLocation()
  const tone = toneFor(pathname)
  const searched = searchOf({ pathname, search }) !== undefined
  const onDesk = currentPlace(pathname, [...DESK, SECTIONS[4]], searched)
  const onPhone = currentPlace(pathname, SECTIONS, searched)
  const waiting = useReviewCount()
  // A new screen opens at its top: all screens share the page's scroll. Not the list a screen was opened from, on
  // the phone: it stayed under that screen (the collections), and going back finds it where it was left. Nor the
  // search there, which puts itself where it was when one of its results is left.
  const last = useRef(pathname)
  useEffect(() => {
    const before = last.current
    last.current = pathname
    if ((before.startsWith(`${pathname}/`) || pathname === '/busca') && ownScroller()) return
    scrollScreen(0)
  }, [pathname])

  return (
    <ToneContext value={tone}>
      {/* On the computer the app takes the whole window, however wide: the menu at its left edge, the screen in the rest. */}
      <div data-tone={tone} data-screen="" className="flex bg-plane max-lg:h-dvh max-lg:flex-col max-lg:overflow-hidden lg:min-h-dvh lg:overflow-x-clip">
        {/* On the computer: a menu at the left, with the app's clipboard (which opens the family's other apps), its
            places and Ajustes, by icon and name on a wide window and by icon alone on a narrower one. */}
        <aside className="hidden border-r border-line lg:sticky lg:top-0 lg:z-[46] lg:flex lg:h-dvh lg:w-[72px] lg:shrink-0 lg:flex-col lg:items-center lg:gap-2 lg:py-5 xl:w-56 xl:items-stretch xl:px-3">
          {/* The name gives way to the family's other apps while the switcher is open: they open over it. */}
          <div className="group flex items-start gap-3 xl:px-1.5">
            <AppSwitcher app="task" />
            <span aria-hidden className="hidden pt-2 font-display text-lg leading-6 font-bold xl:block transition-opacity duration-200 group-has-[[aria-expanded=true]]:opacity-0">
              NoneTask
            </span>
          </div>
          <nav aria-label="Menu" className="mt-4 flex flex-col items-center gap-2 xl:mt-2 xl:items-stretch xl:gap-0.5">
            {DESK.map((section) => (
              <DeskLink key={section.to} section={section} active={section.to === onDesk} badge={section.to === '/revisao' ? waiting : undefined} />
            ))}
          </nav>
          <div className="flex-1" />
          <DeskLink section={SECTIONS[4]} active={onDesk === '/ajustes'} />
          <SyncLine compact />
        </aside>

        <main className="min-w-0 flex-1 max-lg:flex max-lg:min-h-0 max-lg:flex-col">
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
        </main>

        {/* Under the content, not over it: the content scrolls (and bounces) between the bars, which stay put. */}
        <nav aria-label="Menu" data-bottom-bar="" className="shrink-0 border-t border-line bg-plane pb-[env(safe-area-inset-bottom)] lg:hidden">
          <div className="relative mx-auto grid max-w-md grid-cols-5">
            <BottomMark place={SECTIONS.findIndex((section) => section.to === onPhone)} />
            {SECTIONS.map(({ to, label, icon: Icon }) => {
              const active = to === onPhone
              return (
                <Link
                  key={to}
                  to={to}
                  aria-current={active ? 'page' : undefined}
                  // A tap on the place of the screen already open goes back to its top.
                  onClick={() => {
                    if (pathname === to) scrollToTop()
                  }}
                  className={cx('flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition', active ? 'text-accent-ink' : 'text-ink-2')}
                >
                  <span className="relative flex h-7 w-12 items-center justify-center">
                    <Icon size={20} strokeWidth={1.8} />
                    {to === '/revisao' && waiting > 0 && <span aria-hidden className="absolute top-0 right-2 size-2 rounded-full bg-accent ring-2 ring-plane" />}
                  </span>
                  {label}
                </Link>
              )
            })}
          </div>
        </nav>
      </div>
    </ToneContext>
  )
}
