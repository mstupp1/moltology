import { describe, expect, it } from 'vitest'
import { gradeQuiz } from './quiz'

describe('gradeQuiz', () => {
  it('returns zeroed fail result when no questions are provided', () => {
    expect(gradeQuiz([], {})).toEqual({
      scorePercent: 0,
      correctCount: 0,
      total: 0,
      passed: false,
      results: [],
    })
  })

  it('scores answers against passing threshold and preserves explanations', () => {
    const questions = [
      { id: 'q1', correctIndex: 1, explanation: 'Keep one priority.' },
      { id: 'q2', correctIndex: 0, explanation: 'Leave space to harden.' },
    ]
    const passed = gradeQuiz(questions, { q1: 1, q2: 0 }, 80)
    expect(passed.passed).toBe(true)
    expect(passed.scorePercent).toBe(100)
    expect(passed.correctCount).toBe(2)

    const partial = gradeQuiz(questions, { q1: 1, q2: 2 }, 80)
    expect(partial.passed).toBe(false)
    expect(partial.scorePercent).toBe(50)
    expect(partial.results[0].correct).toBe(true)
    expect(partial.results[1].correct).toBe(false)
    expect(partial.results[1].selectedIndex).toBe(2)
    expect(partial.results[1].correctIndex).toBe(0)
    expect(partial.results[1].explanation).toBe('Leave space to harden.')
  })

  it('handles missing selections cleanly', () => {
    const result = gradeQuiz([{ id: 'q1', correctIndex: 0 }], {})
    expect(result.results[0].selectedIndex).toBeNull()
    expect(result.results[0].correct).toBe(false)
  })
})
