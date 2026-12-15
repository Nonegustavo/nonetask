import { Settings } from 'lucide-react'
import { Page } from '../../components/ui'
import { AppUpdateCard } from '../../ota/AppUpdateCard'
import { HolidaysCard } from './HolidaysCard'
import { JournalCard } from './JournalCard'
import { RemindersCard } from './RemindersCard'
import { SyncCard } from './SyncCard'

export default function SettingsPage() {
  return (
    <Page title="Ajustes" icon={Settings} tone="settings">
      <SyncCard />
      <JournalCard />
      <RemindersCard />
      <HolidaysCard />
      <AppUpdateCard />
    </Page>
  )
}
