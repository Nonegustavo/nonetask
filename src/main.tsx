// First of all: it may have to put the address back before the router (in App) reads it.
import './ota/early'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { startCaretInView } from './lib/caretInView'
import { startKeyboardWatch } from './lib/keyboard'
import { bundleStarted, switchBundle } from './ota/boot'
import { startDaily } from './features/journal/daily'
import { startReminders } from './features/reminders/native'
import { startDeviceCalendar } from './features/calendar/device'
import { startWidgetSync } from './features/widget/sync'
import { startGridLines } from './components/gridLines'
import { startSync } from './sync/controller'
// As fontes da identidade (Folhas 2), servidas pelo próprio app: funcionam sem internet e no Android.
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/inter/wght-italic.css'
import '@fontsource-variable/space-grotesk/wght.css'
import './index.css'

async function boot() {
  // In the Android app, a newer version already downloaded takes over here: the page reloads into it,
  // and this one starts nothing. Whatever goes wrong with that, the app opens.
  if (await switchBundle().catch(() => false)) return

  startSync()
  // The line being written stays in sight when the keyboard comes up.
  startCaretInView()
  startKeyboardWatch()
  // Today's repeating bullets, the phone's alarms for the bullets with a time, and the home-screen widget.
  startDaily()
  startReminders()
  startDeviceCalendar()
  startWidgetSync()
  // All data lives in IndexedDB first; ask the browser not to evict it under storage pressure.
  void navigator.storage?.persist?.()

  // Lines of text one square apart, whatever the phone's text size.
  startGridLines()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  bundleStarted()
}

void boot()
