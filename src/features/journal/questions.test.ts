import { describe, expect, it } from 'vitest'
import { DAY_QUESTIONS, MONTH_QUESTIONS, questionFor, questionsOf } from './questions'

describe('questions', () => {
  it("uses the app's lists unless others were written", () => {
    expect(questionsOf({})).toEqual({ on: true, day: DAY_QUESTIONS, month: MONTH_QUESTIONS })
    expect(questionsOf({ questions: { on: false, day: [' Como foi? ', ''], month: [] } })).toEqual({
      on: false,
      day: ['Como foi?'],
      month: MONTH_QUESTIONS,
    })
  })

  it('picks the same question for the same day, and another one on asking', () => {
    const first = questionFor('day:2026-12-15', DAY_QUESTIONS)
    expect(questionFor('day:2026-12-15', DAY_QUESTIONS)).toBe(first)
    expect(questionFor('day:2026-12-15', DAY_QUESTIONS, 1)).not.toBe(first)
    expect(DAY_QUESTIONS).toContain(first)
    expect(questionFor('day:2026-12-15', [])).toBeUndefined()
  })
})
