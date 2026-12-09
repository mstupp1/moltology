import { describe, expect, it } from 'vitest'
import {
  DAILY_QUESTION_ANSWER_XP,
  DAILY_QUESTION_CATEGORIES,
  DAILY_QUESTION_CORRECT_BONUS_XP,
  DAILY_QUESTION_CORRECT_GEMS,
  dailyQuestionRewards,
  dailyQuestionSourceKey,
  isDailyQuestionCategory,
  isDailyQuestionDate,
} from './daily-question'

describe('daily-question domain helpers', () => {
  it('pays answer XP on wrong answers and adds XP + Gems when correct', () => {
    expect(dailyQuestionRewards(false)).toEqual({
      xp: DAILY_QUESTION_ANSWER_XP,
      gems: 0,
    })
    expect(dailyQuestionRewards(true)).toEqual({
      xp: DAILY_QUESTION_ANSWER_XP + DAILY_QUESTION_CORRECT_BONUS_XP,
      gems: DAILY_QUESTION_CORRECT_GEMS,
    })
  })

  it('formats date-scoped ledger source keys', () => {
    expect(dailyQuestionSourceKey('2026-12-08')).toBe('daily_question:2026-12-08')
  })

  it('validates categories strictly', () => {
    for (const cat of DAILY_QUESTION_CATEGORIES) {
      expect(isDailyQuestionCategory(cat)).toBe(true)
    }
    expect(isDailyQuestionCategory('other')).toBe(false)
    expect(isDailyQuestionCategory(null)).toBe(false)
  })

  it('validates YYYY-MM-DD calendar dates strictly', () => {
    expect(isDailyQuestionDate('2026-12-08')).toBe(true)
    expect(isDailyQuestionDate('2026-02-28')).toBe(true)
    expect(isDailyQuestionDate('2026-02-30')).toBe(false)
    expect(isDailyQuestionDate('2026-13-01')).toBe(false)
    expect(isDailyQuestionDate('12-08-2026')).toBe(false)
  })
})
