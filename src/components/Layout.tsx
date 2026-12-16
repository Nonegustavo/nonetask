import { CalendarDays, CalendarRange, Library, NotebookPen, RotateCcw, Search, Settings, type LucideIcon } from 'lucide-react'
import { Suspense, useEffect } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { useReviewCount } from '../db/hooks'
import { db, SETTINGS_ID } from '../db/schema'
import { applyDots } from '../lib/dots'
import { applyTheme } from '../lib/theme'
import { SyncLine } from '../features/settings/SyncLine'
import { AppIcon, appName, type FamilyApp } from './AppIcon'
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
  { to: '/mes', label: 'Mês', icon: CalendarDays, tone: 'month' },
  { to: '/futuro', label: 'Futuro', icon: CalendarRange, tone: 'future' },
  { to: '/ajustes', label: 'Ajustes', icon: Settings, tone: 'settings' },
]

/** The computer's menu, in the order of the family's screens (Folhas 2); Ajustes goes at the bottom. */
const DESK: Section[] = [
  SECTIONS[0],
  SECTIONS[2],
  SECTIONS[3],
  { to: '/colecoes', label: 'Coleções', icon: Library, tone: 'today' },
  SECTIONS[1],
  { to: '/busca', label: 'Busca', icon: Search, tone: 'today' },
]

/** The other apps of the family, at the bottom of the computer's menu: each opens its site. */
const FAMILY: { app: FamilyApp; url: string }[] = [
  { app: 'note', url: 'https://nonegustavo.github.io/nonenote/' },
  { app: 'cash', url: 'https://nonegustavo.github.io/nonecash/' },
  { app: 'fit', url: 'https://nonegustavo.github.io/fitness/' },
]

const toneFor = (pathname: string): Tone =>
  SECTIONS.find((s) => s.to !== '/' && (pathname === s.to || pathname.startsWith(`${s.to}/`)))?.tone ?? 'today'

/** How many bullets wait in the review, on the corner of its icon. */
function Badge({ count }: { count: number }) {
  if (count === 0) return null
  return (
    <span className="absolute -top-1 -right-1 min-w-4.5 rounded-full bg-accent px-1 text-center font-display text-[10px] leading-4.5 font-bold text-on-accent tabular-nums">
      {count > 99 ? '99+' : count}
    </span>
  )
}

/** One place of the computer's menu: its icon alone, the name on hover and for screen readers. */
function DeskLink({ section: { to, label, icon: Icon }, badge }: { section: Section; badge?: number }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      aria-label={badge ? `${label}, ${badge} para decidir` : label}
      title={label}
      className={({ isActive }) =>
        cx(
          'relative flex size-11 items-center justify-center rounded-[10px] transition',
          isActive ? 'bg-accent/18 text-accent-ink' : 'text-ink-2 hover:bg-surface hover:text-ink',
        )
      }
    >
      <Icon size={22} strokeWidth={1.8} />
      {badge !== undefined && <Badge count={badge} />}
    </NavLink>
  )
}

declare global {
  interface Window {
    /** Asked by the Android app before going back: "handled" when it closed an open sheet instead. */
    nonetaskBack?: () => 'handled' | 'none'
  }
}

window.nonetaskBack = () => {
  // The sheets (and the week's month drawer) close on Escape, the innermost first.
  if (!document.querySelector('[role="dialog"], [data-closes-on-back]')) return 'none'
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  return 'handled'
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
  const { pathname } = useLocation()
  const tone = toneFor(pathname)
  const waiting = useReviewCount()
  // A new screen opens at its top: all screens share the page's scroll.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <ToneContext value={tone}>
      <div data-tone={tone} data-screen="" className="min-h-dvh overflow-x-clip bg-plane lg:mx-auto lg:flex lg:max-w-[1680px]">
        {/* On the computer: a narrow menu at the left, with the app's clipboard, its places and the family's other apps. */}
        <aside className="hidden border-r border-line lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[72px] lg:shrink-0 lg:flex-col lg:items-center lg:gap-2 lg:py-5">
          <AppIcon app="task" size={40} label="NoneTask" />
          <nav aria-label="Menu" className="mt-4 flex flex-col items-center gap-2">
            {DESK.map((section) => (
              <DeskLink key={section.to} section={section} badge={section.to === '/revisao' ? waiting : undefined} />
            ))}
          </nav>
          <div className="flex-1" />
          <DeskLink section={SECTIONS[4]} />
          <SyncLine compact />
          <ul aria-label="Outros apps" className="mt-2 flex flex-col items-center gap-2.5">
            {FAMILY.map(({ app, url }) => (
              <li key={app}>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener"
                  title={`Abrir o ${appName(app)}`}
                  className="flex rounded-md transition hover:scale-110 focus-visible:scale-110"
                >
                  <AppIcon app={app} size={28} label={`Abrir o ${appName(app)}`} />
                </a>
              </li>
            ))}
          </ul>
        </aside>

        <main className="min-w-0 flex-1">
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
        </main>

        <nav aria-label="Menu" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-plane/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
          <div className="mx-auto grid max-w-md grid-cols-5">
            {SECTIONS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  cx('flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition', isActive ? 'text-accent-ink' : 'text-ink-2')
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={cx('relative flex h-7 w-12 items-center justify-center rounded-full transition', isActive && 'bg-accent/18')}>
                      <Icon size={20} strokeWidth={1.8} />
                      {to === '/revisao' && waiting > 0 && (
                        <span aria-hidden className="absolute top-0 right-2 size-2 rounded-full bg-accent ring-2 ring-plane" />
                      )}
                    </span>
                    {label}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>
      </div>
    </ToneContext>
  )
}
