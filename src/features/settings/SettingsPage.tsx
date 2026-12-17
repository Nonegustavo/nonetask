import { ChevronRight, Paperclip, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { Card, Page } from '../../components/ui'
import { AppUpdateCard } from '../../ota/AppUpdateCard'
import { AppearanceCard } from './AppearanceCard'
import { CalendarCard } from './CalendarCard'
import { HolidaysCard } from './HolidaysCard'
import { JournalCard } from './JournalCard'
import { RemindersCard } from './RemindersCard'
import { SyncCard } from './SyncCard'
import { VibrationCard } from './VibrationCard'

export default function SettingsPage() {
  return (
    <Page title="Ajustes" tone="settings">
      <SyncCard />
      <Card>
        <ul className="divide-y divide-line">
          <li>
            <Link to="/anexos" className="flex items-center gap-3 py-2.5">
              <Paperclip size={18} className="text-accent-ink" />
              <span className="flex-1">Anexos</span>
              <ChevronRight size={16} className="text-muted" />
            </Link>
          </li>
          <li>
            <Link to="/lixeira" className="flex items-center gap-3 py-2.5">
              <Trash2 size={18} className="text-accent-ink" />
              <span className="flex-1">Lixeira</span>
              <ChevronRight size={16} className="text-muted" />
            </Link>
          </li>
        </ul>
      </Card>
      <JournalCard />
      <AppearanceCard />
      <RemindersCard />
      <CalendarCard />
      <VibrationCard />
      <HolidaysCard />
      <AppUpdateCard />
    </Page>
  )
}
