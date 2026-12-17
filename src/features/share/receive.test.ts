import { describe, expect, it } from 'vitest'
import { sharedBullet } from './receive'

describe('shared into a bullet', () => {
  it('attaches a link, named by the subject, and keeps the words around it', () => {
    expect(sharedBullet({ text: 'https://exemplo.com/receita', subject: 'Bolo de cenoura' })).toEqual({
      text: '',
      attach: [{ kind: 'link', url: 'https://exemplo.com/receita', label: 'Bolo de cenoura' }],
    })
    expect(sharedBullet({ text: 'Olha isso: https://exemplo.com/a.', subject: '' })).toEqual({
      text: 'Olha isso:',
      attach: [{ kind: 'link', url: 'https://exemplo.com/a' }],
    })
  })

  it('writes a plain text in one line, with the subject when it adds something', () => {
    expect(sharedBullet({ text: 'linha um\nlinha dois', subject: '' })).toEqual({ text: 'linha um linha dois', attach: [] })
    expect(sharedBullet({ text: 'comprar pão', subject: 'Mercado' })).toEqual({ text: 'Mercado — comprar pão', attach: [] })
    expect(sharedBullet({ text: 'Mercado: pão', subject: 'Mercado' })).toEqual({ text: 'Mercado: pão', attach: [] })
    expect(sharedBullet({ text: '', subject: 'Só assunto' })).toEqual({ text: 'Só assunto', attach: [] })
  })
})
