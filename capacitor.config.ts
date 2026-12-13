import type { CapacitorConfig } from '@capacitor/cli'

// The Android app wraps the same web build (`npm run build:android`): notifications and the web part
// updating itself (src/ota).
const config: CapacitorConfig = {
  appId: 'io.github.nonegustavo.nonetask',
  appName: 'NoneTask',
  webDir: 'dist',
  plugins: {
    // Task reminders: the app's line in the status bar, in its violet.
    LocalNotifications: { smallIcon: 'ic_stat_nonetask', iconColor: '#6d28d9' },
  },
}

export default config
