import { describe, expect, it } from 'vitest'
import { cutAt } from './ranges'

const cut = (...args: Parameters<typeof cutAt>) => cutAt(...args).map(({ text, found }) => (found ? `[${text}]` : text))

describe('cutAt', () => {
  it('cuts a text at the ranges, and joining the pieces gives it back', () => {
    expect(cut('trocar o pneu', [{ from: 9, to: 13 }])).toEqual(['trocar o ', '[pneu]'])
    expect(cut('pneu e roda', [{ from: 0, to: 4 }, { from: 7, to: 11 }])).toEqual(['[pneu]', ' e ', '[roda]'])
    expect(cut('trocar o pneu', [])).toEqual(['trocar o pneu'])
  })

  it('takes only what falls in a part of the text', () => {
    // "trocar o pneu novo" in three parts, with "o pneu n" found.
    const found = [{ from: 7, to: 15 }]
    expect(cut('trocar ', found, 0)).toEqual(['trocar '])
    expect(cut('o pneu', found, 7)).toEqual(['[o pneu]'])
    expect(cut(' novo', found, 13)).toEqual(['[ n]', 'ovo'])
  })
})
