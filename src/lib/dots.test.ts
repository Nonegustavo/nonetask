import { describe, expect, it } from 'vitest'
import { DOT_CONTRASTS, DOT_SIZES, dotVars } from './dots'

describe('os pontos da página', () => {
  it('sem ajuste, ficam como sempre foram', () => {
    expect(dotVars(undefined)).toEqual({ '--dot-r': undefined, '--dot-color': undefined })
    expect(dotVars({ size: 'm', contrast: 'm' })).toEqual({ '--dot-r': undefined, '--dot-color': undefined })
  })

  it('a grossura muda o raio e o contraste mistura a cor do texto no papel', () => {
    expect(dotVars({ size: 'xl' })['--dot-r']).toBe('2.2px')
    expect(dotVars({ size: 'xs' })['--dot-r']).toBe('0.8px')
    expect(dotVars({ contrast: 'xl' })['--dot-color']).toBe('color-mix(in oklab, var(--ink) 42%, var(--paper))')
  })

  it('cinco paradas em cada, com o padrão no meio', () => {
    expect(DOT_SIZES.map((stop) => stop.value)).toEqual(['xs', 's', 'm', 'l', 'xl'])
    expect(DOT_CONTRASTS[2].value).toBe('m')
  })
})
