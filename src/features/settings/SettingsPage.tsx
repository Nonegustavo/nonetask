import { Page } from '../../components/ui'
import { AppUpdateCard } from '../../ota/AppUpdateCard'
import { AppearanceCard } from './AppearanceCard'
import { HolidaysCard } from './HolidaysCard'
import { JournalCard } from './JournalCard'
import { RemindersCard } from './RemindersCard'
import { SyncCard } from './SyncCard'
import { VibrationCard } from './VibrationCard'

export default function SettingsPage() {
  return (
    <Page title="Ajustes" tone="settings">
      <SyncCard />
      <JournalCard />
      <AppearanceCard />
      <RemindersCard />
      <VibrationCard />
      <HolidaysCard />
      <AppUpdateCard />
    </Page>
  )
}
