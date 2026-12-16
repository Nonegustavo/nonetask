import { describe, expect, it } from 'vitest'
import { isSoft, levelFor, levelIndex, sharedLevel, SOFT_PULSE_MS, VIBRATION_EVENTS, VIBRATION_LEVELS, vibrationSetting, withAllLevels, withLevel } from './vibration'

describe('vibração', () => {
  it('sem ajuste, tudo leve e lembretes vibrando, como antes', () => {
    expect(vibrationSetting(undefined)).toEqual({ on: true, events: {}, reminders: true })
    for (const { event } of VIBRATION_EVENTS) expect(levelFor(undefined, event)).toBe('light')
    expect(sharedLevel(undefined)).toBe('light')
  })

  it('desligada, nenhum momento vibra, mas guarda as intensidades escolhidas', () => {
    const stored = { on: false, events: { done: 'strong' as const } }
    expect(levelFor(stored, 'done')).toBe('off')
    expect(levelFor({ ...stored, on: true }, 'done')).toBe('strong')
  })

  it('cada momento tem a sua intensidade', () => {
    const stored = withLevel(withLevel(undefined, 'done', 'strong'), 'swipe', 'off')
    expect(levelFor(stored, 'done')).toBe('strong')
    expect(levelFor(stored, 'swipe')).toBe('off')
    expect(levelFor(stored, 'add')).toBe('light')
    expect(sharedLevel(stored)).toBeUndefined()
  })

  it('"Todos" põe a mesma intensidade em todos e mantém o resto', () => {
    const stored = withAllLevels({ on: true, events: { done: 'strong' }, reminders: false }, 'medium')
    expect(sharedLevel(stored)).toBe('medium')
    for (const { event } of VIBRATION_EVENTS) expect(levelFor(stored, event)).toBe('medium')
    expect(stored.reminders).toBe(false)
  })

  it('tem quatro níveis mais suaves que o leve, do mais fraco ao mais forte', () => {
    const order = VIBRATION_LEVELS.map((option) => option.value)
    expect(order).toEqual(['off', 'soft1', 'soft2', 'soft3', 'soft4', 'light', 'medium', 'strong'])
    const pulses = order.filter(isSoft).map((level) => SOFT_PULSE_MS[level])
    expect(pulses).toEqual([...pulses].sort((a, b) => a - b))
    expect(levelIndex('soft1')).toBeLessThan(levelIndex('light'))
    expect(levelIndex(undefined)).toBe(levelIndex('light'))
    expect(levelFor(withLevel(undefined, 'done', 'soft2'), 'done')).toBe('soft2')
  })
})
