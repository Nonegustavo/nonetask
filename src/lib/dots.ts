/**
 * The dots of the page (the notebook's grid): how thick and how strong against the paper. Pure, so the
 * settings, the page and the tests share it.
 */

export type DotSize = 'xs' | 's' | 'm' | 'l' | 'xl'
export type DotContrast = 'xs' | 's' | 'm' | 'l' | 'xl'

export interface DotSetting {
  size?: DotSize
  contrast?: DotContrast
}

/** The dot's radius, in px; 'm' is the page as it always was. */
const RADIUS: Record<DotSize, number> = { xs: 0.8, s: 1.05, m: 1.3, l: 1.7, xl: 2.2 }

/** How much of the text's color goes into the paper's to draw the dot, in %; 'm' leaves the theme's own dot color. */
const MIX: Record<DotContrast, number | undefined> = { xs: 6, s: 10, m: undefined, l: 28, xl: 42 }

export const DOT_SIZES: readonly { value: DotSize; label: string }[] = [
  { value: 'xs', label: 'Mínima' },
  { value: 's', label: 'Fina' },
  { value: 'm', label: 'Padrão' },
  { value: 'l', label: 'Grossa' },
  { value: 'xl', label: 'Máxima' },
]

export const DOT_CONTRASTS: readonly { value: DotContrast; label: string }[] = [
  { value: 'xs', label: 'Mínimo' },
  { value: 's', label: 'Baixo' },
  { value: 'm', label: 'Padrão' },
  { value: 'l', label: 'Alto' },
  { value: 'xl', label: 'Máximo' },
]

/** The custom properties the page's dots read (index.css, `.paper`); none for the defaults. */
export function dotVars(setting: DotSetting | undefined): Record<'--dot-r' | '--dot-color', string | undefined> {
  const radius = RADIUS[setting?.size ?? 'm'] ?? RADIUS.m
  const mix = MIX[setting?.contrast ?? 'm']
  return {
    '--dot-r': radius === RADIUS.m ? undefined : `${radius}px`,
    '--dot-color': mix === undefined ? undefined : `color-mix(in oklab, var(--ink) ${mix}%, var(--paper))`,
  }
}

/** Puts the chosen dots on every page of the app. */
export function applyDots(setting: DotSetting | undefined): void {
  if (typeof document === 'undefined') return
  const style = document.documentElement.style
  for (const [name, value] of Object.entries(dotVars(setting))) {
    if (value === undefined) style.removeProperty(name)
    else style.setProperty(name, value)
  }
}
