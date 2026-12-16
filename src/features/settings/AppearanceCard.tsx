import { StopSlider } from '../../components/Slider'
import { Card, Field, Segmented } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import type { Theme } from '../../db/types'
import { DOT_CONTRASTS, DOT_SIZES } from '../../lib/dots'

const THEMES: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
  { value: 'system', label: 'Sistema' },
]

/** Light, dark, or as the device is (the Layout puts it on the page); and the page's dots. */
export function AppearanceCard() {
  const settings = useSettings()
  return (
    <Card title="Aparência">
      <Field label="Tema" group hint="Sistema segue o modo claro ou escuro do aparelho.">
        <Segmented label="Tema" value={settings.theme ?? 'system'} options={THEMES} onChange={(theme) => void updateSettings(() => ({ theme }))} />
      </Field>
      <div className="mt-5 space-y-3">
        <p className="text-sm font-medium text-ink-2">Pontos da página</p>
        {/* A bit of the page, to see the dots change as the sliders move. */}
        <div aria-hidden className="paper h-[calc(var(--g)*3)] !p-0" />
        <Field label="Grossura" group>
          <StopSlider
            label="Grossura dos pontos"
            value={settings.dots?.size ?? 'm'}
            stops={DOT_SIZES}
            onChange={(size) => void updateSettings((now) => ({ dots: { ...now.dots, size } }))}
          />
        </Field>
        <Field label="Contraste" group>
          <StopSlider
            label="Contraste dos pontos"
            value={settings.dots?.contrast ?? 'm'}
            stops={DOT_CONTRASTS}
            onChange={(contrast) => void updateSettings((now) => ({ dots: { ...now.dots, contrast } }))}
          />
        </Field>
      </div>
    </Card>
  )
}
