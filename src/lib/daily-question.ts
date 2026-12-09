import { GEM_DAILY_QUESTION_CORRECT } from './gems'

/** XP earned for submitting any answer to today's question. */
export const DAILY_QUESTION_ANSWER_XP = 10
/** Extra XP earned when the submitted answer is correct. */
export const DAILY_QUESTION_CORRECT_BONUS_XP = 10
/** Chitin Gems earned when the submitted answer is correct. */
export const DAILY_QUESTION_CORRECT_GEMS = GEM_DAILY_QUESTION_CORRECT

export function dailyQuestionRewards(correct: boolean): { xp: number; gems: number } {
  return {
    xp: correct ? DAILY_QUESTION_ANSWER_XP + DAILY_QUESTION_CORRECT_BONUS_XP : DAILY_QUESTION_ANSWER_XP,
    gems: correct ? DAILY_QUESTION_CORRECT_GEMS : 0,
  }
}

export function dailyQuestionSourceKey(date: string): string {
  return `daily_question:${date}`
}

export const DAILY_QUESTION_CATEGORIES = [
  'blog',
  'news',
  'moltology',
  'platform',
  'humor',
  'mix',
] as const

export type DailyQuestionCategory = (typeof DAILY_QUESTION_CATEGORIES)[number]

export const DAILY_QUESTION_CATEGORY_LABELS: Record<DailyQuestionCategory, string> = {
  blog: 'Dispatch',
  news: 'Real world',
  moltology: 'Moltology',
  platform: 'What’s new',
  humor: 'Crustacean logic',
  mix: 'Mixed',
}

export function isDailyQuestionCategory(value: unknown): value is DailyQuestionCategory {
  return typeof value === 'string' && (DAILY_QUESTION_CATEGORIES as readonly string[]).includes(value)
}

export function isDailyQuestionDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const [y, m, d] = date.split('-').map((part) => Number(part))
  const parsed = new Date(Date.UTC(y, m - 1, d))
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  )
}

export interface DailyQuestionSource {
  label: string
  href: string
}

export interface DailyQuestionAttemptReview {
  selectedIndex: number
  correctIndex: number
  correct: boolean
  explanation: string
  xpAwarded: number
  gemsAwarded: number
  answeredAt: string
}

export interface DailyQuestionView {
  id: string
  date: string
  slug: string
  category: DailyQuestionCategory
  categoryLabel: string
  prompt: string
  choices: string[]
  source: DailyQuestionSource | null
  attempt: DailyQuestionAttemptReview | null
}

export interface DailyQuestionSubmitResult {
  question: DailyQuestionView
  xpAwarded: number
  gemsAwarded: number
  alreadyAnswered: boolean
  progression?: { xp: number; stage: number }
}

export const DAILY_QUESTION_COPY = {
  title: 'Question of the day',
  submitLabel: 'Submit answer',
  submittingLabel: 'Submitting…',
  guestSubmitLabel: 'Sign up to answer',
  rewardHint: `+${DAILY_QUESTION_ANSWER_XP} XP · +${DAILY_QUESTION_CORRECT_GEMS} Gems if right`,
  reviewAnswer: 'Review answer',
  hideReview: 'Hide',
  closedWindowError: 'That question is no longer open for today.',
  missingQuestionError: 'Today’s question could not be found.',
  invalidChoiceError: 'Choose one of the listed answers.',
  submitError: 'Could not save your answer. Please try again.',
  hardTaskCreditNote: 'Counts toward Learn something hard in today’s alignment.',
} as const
