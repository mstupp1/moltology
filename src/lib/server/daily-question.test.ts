import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dailyQuestionAttempts, dailyQuestions, xpTransactions } from '../../db/schema'

const syncUserProgression = vi.fn(async () => ({ xp: 120, stage: 1 }))
const awardGems = vi.fn(async () => {})
const tryCheckGemMilestones = vi.fn(async () => {})
const ensureUserProfile = vi.fn(async () => null)

vi.mock('./db-services', () => ({
  syncUserProgression: (...args: unknown[]) => syncUserProgression(...(args as [])),
}))

vi.mock('./gems', () => ({
  awardGems: (...args: unknown[]) => awardGems(...(args as [])),
  tryCheckGemMilestones: (...args: unknown[]) => tryCheckGemMilestones(...(args as [])),
}))

vi.mock('../user-sync', () => ({
  ensureUserProfile: (...args: unknown[]) => ensureUserProfile(...(args as [])),
}))

import { getDailyQuestionHandler, submitDailyQuestionHandler } from './daily-question'

const QUESTION_ROW = {
  id: '11111111-1111-4111-8111-111111111111',
  date: '2026-12-08',
  slug: 'boba-short-pour-recovery',
  category: 'mix',
  prompt: 'Why was interrupting the cup seal the key move in the boba test?',
  choices: [
    'It warmed the ice before delivery',
    'It caught a short pour while the cup was still open',
    'It proved floating grippers cannot pour tea',
  ],
  correctIndex: 1,
  explanation: 'Catching a mistake while it is still reversible beats a clean demo that seals a defect.',
  sourceLabel: 'Read the dispatch',
  sourceHref: '/news/embodied-ai-boba-test',
  weekKey: '2026-12-07',
  status: 'published' as const,
  createdAt: new Date('2026-12-07T12:00:00Z'),
  updatedAt: new Date('2026-12-07T12:00:00Z'),
}

function makeMockDb(opts: {
  question?: typeof QUESTION_ROW | null
  attempt?: Record<string, unknown> | null
} = {}) {
  const question = opts.question === undefined ? QUESTION_ROW : opts.question
  let storedAttempt = opts.attempt ?? null
  const xpInserts: Array<Record<string, unknown>> = []
  let selectCall = 0

  const db = {
    select: vi.fn(() => ({
      from: vi.fn((table: unknown) => ({
        where: vi.fn(() => ({
          limit: vi.fn(async () => {
            selectCall += 1
            if (table === dailyQuestions) return question ? [question] : []
            if (table === dailyQuestionAttempts) return storedAttempt ? [storedAttempt] : []
            return []
          }),
        })),
      })),
    })),
    insert: vi.fn((table: unknown) => ({
      values: vi.fn((vals: Record<string, unknown>) => ({
        onConflictDoNothing: vi.fn(() => {
          if (table === xpTransactions) {
            xpInserts.push(vals)
            return Promise.resolve([])
          }
          return {
            returning: vi.fn(async () => {
              if (table === dailyQuestionAttempts) {
                if (storedAttempt) return []
                storedAttempt = {
                  id: '22222222-2222-4222-8222-222222222222',
                  answeredAt: new Date('2026-12-08T15:00:00Z'),
                  ...vals,
                }
                return [storedAttempt]
              }
              return []
            }),
          }
        }),
      })),
    })),
    _xpInserts: xpInserts,
    _getSelectCalls: () => selectCall,
  }

  return db
}

const NOW = new Date('2026-12-08T15:00:00Z')

describe('daily-question server handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('strips answer key and explanation for guests and unanswered members', async () => {
    const db = makeMockDb()
    const view = await getDailyQuestionHandler({
      data: { date: '2026-12-08' },
      context: { db: db as any },
      now: NOW,
    })

    expect(view).not.toBeNull()
    expect(view?.prompt).toBe(QUESTION_ROW.prompt)
    expect(view?.attempt).toBeNull()
    expect(view).not.toHaveProperty('correctIndex')
    expect(view).not.toHaveProperty('explanation')
  })

  it('returns null when no question exists or when requested date is outside the writable window', async () => {
    const emptyDb = makeMockDb({ question: null })
    expect(
      await getDailyQuestionHandler({
        data: { date: '2026-12-08' },
        context: { db: emptyDb as any },
        now: NOW,
      }),
    ).toBeNull()

    const futureDb = makeMockDb()
    expect(
      await getDailyQuestionHandler({
        data: { date: '2026-12-20' },
        context: { db: futureDb as any },
        now: NOW,
      }),
    ).toBeNull()
  })

  it('awards 20 XP and 5 Chitin Gems on a correct answer', async () => {
    const db = makeMockDb()
    const result = await submitDailyQuestionHandler({
      data: {
        date: '2026-12-08',
        questionId: QUESTION_ROW.id,
        selectedIndex: 1,
      },
      context: { user: { sub: 'user-1' }, db: db as any },
      now: NOW,
    })

    expect(result.alreadyAnswered).toBe(false)
    expect(result.xpAwarded).toBe(20)
    expect(result.gemsAwarded).toBe(5)
    expect(result.question.attempt).toMatchObject({
      selectedIndex: 1,
      correctIndex: 1,
      correct: true,
      explanation: QUESTION_ROW.explanation,
      xpAwarded: 20,
      gemsAwarded: 5,
    })
    expect(db._xpInserts[0]).toMatchObject({
      userId: 'user-1',
      amount: 20,
      source: 'daily_question',
      sourceKey: 'daily_question:2026-12-08',
    })
    expect(syncUserProgression).toHaveBeenCalledWith(db, 'user-1')
    expect(awardGems).toHaveBeenCalledWith(db, 'user-1', [
      expect.objectContaining({
        amount: 5,
        source: 'daily_question',
        sourceKey: 'daily_question:2026-12-08',
      }),
    ])
    expect(tryCheckGemMilestones).toHaveBeenCalledWith(db, 'user-1')
  })

  it('awards 10 XP and 0 Gems on a wrong answer', async () => {
    const db = makeMockDb()
    const result = await submitDailyQuestionHandler({
      data: {
        date: '2026-12-08',
        questionId: QUESTION_ROW.id,
        selectedIndex: 0,
      },
      context: { user: { sub: 'user-1' }, db: db as any },
      now: NOW,
    })

    expect(result.alreadyAnswered).toBe(false)
    expect(result.xpAwarded).toBe(10)
    expect(result.gemsAwarded).toBe(0)
    expect(result.question.attempt).toMatchObject({
      selectedIndex: 0,
      correctIndex: 1,
      correct: false,
      xpAwarded: 10,
      gemsAwarded: 0,
    })
    expect(db._xpInserts[0]).toMatchObject({ amount: 10, source: 'daily_question' })
    expect(awardGems).not.toHaveBeenCalled()
  })

  it('is idempotent on repeat submissions and does not double-award', async () => {
    const db = makeMockDb({
      attempt: {
        id: '22222222-2222-4222-8222-222222222222',
        userId: 'user-1',
        questionId: QUESTION_ROW.id,
        date: '2026-12-08',
        selectedIndex: 1,
        correct: true,
        xpAwarded: 20,
        gemsAwarded: 5,
        answeredAt: new Date('2026-12-08T14:00:00Z'),
      },
    })

    const result = await submitDailyQuestionHandler({
      data: {
        date: '2026-12-08',
        questionId: QUESTION_ROW.id,
        selectedIndex: 0,
      },
      context: { user: { sub: 'user-1' }, db: db as any },
      now: NOW,
    })

    expect(result.alreadyAnswered).toBe(true)
    expect(result.xpAwarded).toBe(0)
    expect(result.gemsAwarded).toBe(0)
    expect(result.question.attempt?.selectedIndex).toBe(1)
    expect(db._xpInserts).toHaveLength(0)
    expect(awardGems).not.toHaveBeenCalled()
  })

  it('rejects unauthenticated and out-of-window submissions', async () => {
    const db = makeMockDb()
    await expect(
      submitDailyQuestionHandler({
        data: { date: '2026-12-08', questionId: QUESTION_ROW.id, selectedIndex: 1 },
        context: { db: db as any },
        now: NOW,
      }),
    ).rejects.toThrow('Unauthenticated')

    await expect(
      submitDailyQuestionHandler({
        data: { date: '2026-12-15', questionId: QUESTION_ROW.id, selectedIndex: 1 },
        context: { user: { sub: 'user-1' }, db: db as any },
        now: NOW,
      }),
    ).rejects.toThrow('no longer open')
  })
})
