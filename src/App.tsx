import { lazy, Suspense } from 'react'
import { createHashRouter, Navigate, RouterProvider, useLocation, useRouteError } from 'react-router'
import { Layout } from './components/Layout'
import { ToastProvider } from './components/Toast'
import { Button } from './components/ui'
import TodayPage from './features/journal/TodayPage'
import { watchOrigin } from './features/search/session'
import { startSearchKey } from './features/search/shortcut'
import { startBack } from './lib/back'

/** An old link to the months' page there was: the future log, at that month (?mes=AAAA-MM). */
function MonthToFuture() {
  const { search } = useLocation()
  return <Navigate to={`/futuro${search}`} replace />
}

// Hash routing works the same on GitHub Pages, in the installed PWA and inside Capacitor.
const ReviewPage = lazy(() => import('./features/journal/ReviewPage'))
const FuturePage = lazy(() => import('./features/journal/FuturePage'))
const MonthPage = lazy(() => import('./features/journal/MonthPage'))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))
const SearchPage = lazy(() => import('./features/search/SearchPage'))
const ZenPage = lazy(() => import('./features/zen/ZenPage'))
const CollectionsPage = lazy(() => import('./features/collections/CollectionsPage'))
const TrashPage = lazy(() => import('./features/trash/TrashPage'))
const AttachmentsPage = lazy(() => import('./features/attachments/AttachmentsPage'))

const router = createHashRouter([
  // Modo zen: the day's tasks alone, outside the app's frame (no menu).
  {
    path: '/zen',
    element: (
      <Suspense fallback={null}>
        <ZenPage />
      </Suspense>
    ),
    errorElement: <RouteError />,
  },
  {
    path: '/',
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <TodayPage /> },
      { path: 'revisao', element: <ReviewPage /> },
      // The month's page went away (the future log does what it did): an old link opens the future log there.
      { path: 'mes', element: <MonthToFuture /> },
      { path: 'futuro', element: <FuturePage /> },
      // The list and the reflection of a month gone by, opened by the search.
      { path: 'mes/:month', element: <MonthPage /> },
      { path: 'ajustes', element: <SettingsPage /> },
      { path: 'busca', element: <SearchPage /> },
      // One route for the list and a collection: on the computer both are on the screen, and the list stays.
      { path: 'colecoes/:id?', element: <CollectionsPage /> },
      { path: 'lixeira', element: <TrashPage /> },
      { path: 'anexos', element: <AttachmentsPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

startBack(router, 'nonetaskBack')
watchOrigin(router)
startSearchKey(router)

/** Usually a page chunk that changed after an app update; reloading fetches the new one. */
function RouteError() {
  const error = useRouteError()
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">Algo deu errado</h1>
      <p className="mt-2 text-sm text-ink-2">Pode ser uma atualização do app. Recarregar costuma resolver.</p>
      <Button variant="primary" className="mt-6" onClick={() => location.reload()}>
        Recarregar
      </Button>
      <p className="mt-6 text-xs break-words text-muted">{error instanceof Error ? error.message : String(error)}</p>
    </div>
  )
}

export function App() {
  return (
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>
  )
}
