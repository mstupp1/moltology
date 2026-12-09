import { and, eq, or } from 'drizzle-orm'
import { getDb } from '../../db'
import { dailyQuestionAttempts, dailyQuestions, xpTransactions } from '../../db/schema'
import { isAlignmentDateWritable, localDateString } from '../alignment-tasks'
import {
  DAILY_QUESTION_CATEGORY_LABELS,
  DAILY_QUESTION_COPY,
  dailyQuestionRewards,
  dailyQuestionSourceKey,
  isDailyQuestionCategory,
  isDailyQuestionDate,
  type DailyQuestionCategory,
  type DailyQuestionSubmitResult,
  type DailyQuestionView,
} from '../daily-question'
import { ensureUserProfile } from '../user-sync'
import { syncUserProgression } from './db-services'
import { awardGems, tryCheckGemMilestones } from './gems'
import { resolveWriteAuth, type WriteAuthContext, type WriteAuthData } from './write-auth'

type Db = ReturnType<typeof getDb>

function iso(value: Date | string | null | undefined): string {
  if (!value) return new Date(0).toISOString()
  return value instanceof Date ? value.toISOString() : value
}

function asCategory(value: string): DailyQuestionCategory {
  return isDailyQuestionCategory(value) ? value : 'moltology'
}

function toView(
  question: typeof dailyQuestions.$inferSelect,
  attempt: typeof dailyQuestionAttempts.$inferSelect | null,
): DailyQuestionView {
  const category = asCategory(question.category)
  return {
    id: question.id,
    date: question.date,
    slug: question.slug,
    category,
    categoryLabel: DAILY_QUESTION_CATEGORY_LABELS[category],
    prompt: question.prompt,
    choices: Array.isArray(question.choices) ? question.choices : [],
    source:
      question.sourceLabel && question.sourceHref
        ? { label: question.sourceLabel, href: question.sourceHref }
        : null,
    attempt: attempt
      ? {
          selectedIndex: attempt.selectedIndex,
          correctIndex: question.correctIndex,
          correct: attempt.correct,
          explanation: question.explanation,
          xpAwarded: attempt.xpAwarded,
          gemsAwarded: attempt.gemsAwarded,
          answeredAt: iso(attempt.answeredAt),
        }
      : null,
  }
}

export async function getDailyQuestionHandler(args: {
  data?: ({ date?: string } & WriteAuthData) | null
  context?: WriteAuthContext | null
  now?: Date
} = {}): Promise<DailyQuestionView | null> {
  const now = args.now ?? new Date()
  const auth = await resolveWriteAuth({
    data: args.data,
    context: args.context,
    requireAuth: false,
  })
  const db: Db = auth?.dbClient ?? args.context?.db ?? getDb()

  const requestedDate = args.data?.date?.trim()
  if (requestedDate) {
    if (!isDailyQuestionDate(requestedDate) || !isAlignmentDateWritable(requestedDate, now)) {
      return null
    }
  }
  const targetDate = requestedDate || localDateString(now)

  const [question] = await db
    .select()
    .from(dailyQuestions)
    .where(and(eq(dailyQuestions.date, targetDate), eq(dailyQuestions.status, 'published')))
    .limit(1)

  if (!question) return null

  const viewerId = auth?.userId ?? null
  let attempt: typeof dailyQuestionAttempts.$inferSelect | null = null
  if (viewerId) {
    const [existing] = await db
      .select()
      .from(dailyQuestionAttempts)
      .where(and(eq(dailyQuestionAttempts.userId, viewerId), eq(dailyQuestionAttempts.questionId, question.id)))
      .limit(1)
    attempt = existing ?? null
  }

  return toView(question, attempt)
}

export async function submitDailyQuestionHandler(args: {
  data: {
    date: string
    questionId: string
    selectedIndex: number
  } & WriteAuthData
  context?: WriteAuthContext | null
  now?: Date
}): Promise<DailyQuestionSubmitResult> {
  const now = args.now ?? new Date()
  const auth = await resolveWriteAuth({ data: args.data, context: args.context })
  if (!auth) throw new Error('Unauthenticated: Authentication required.')

  const db: Db = auth.dbClient ?? getDb()
  await ensureUserProfile(auth.userId)

  const targetDate = args.data.date.trim()
  if (!isDailyQuestionDate(targetDate) || !isAlignmentDateWritable(targetDate, now)) {
    throw new Error(DAILY_QUESTION_COPY.closedWindowError)
  }

  const [question] = await db
    .select()
    .from(dailyQuestions)
    .where(
      and(
        eq(dailyQuestions.id, args.data.questionId),
        eq(dailyQuestions.date, targetDate),
        eq(dailyQuestions.status, 'published'),
      ),
    )
    .limit(1)

  if (!question) {
    throw new Error(DAILY_QUESTION_COPY.missingQuestionError)
  }

  const choices = Array.isArray(question.choices) ? question.choices : []
  if (
    !Number.isInteger(args.data.selectedIndex) ||
    args.data.selectedIndex < 0 ||
    args.data.selectedIndex >= choices.length
  ) {
    throw new Error(DAILY_QUESTION_COPY.invalidChoiceError)
  }

  const [existing] = await db
    .select()
    .from(dailyQuestionAttempts)
    .where(
      and(
        eq(dailyQuestionAttempts.userId, auth.userId),
        or(eq(dailyQuestionAttempts.questionId, question.id), eq(dailyQuestionAttempts.date, question.date)),
      ),
    )
    .limit(1)

  if (existing) {
    return {
      question: toView(question, existing),
      xpAwarded: 0,
      gemsAwarded: 0,
      alreadyAnswered: true,
    }
  }

  const correct = args.data.selectedIndex === question.correctIndex
  const { xp, gems } = dailyQuestionRewards(correct)

  const inserted = await db
    .insert(dailyQuestionAttempts)
    .values({
      userId: auth.userId,
      questionId: question.id,
      date: question.date,
      selectedIndex: args.data.selectedIndex,
      correct,
      xpAwarded: xp,
      gemsAwarded: gems,
    })
    .onConflictDoNothing()
    .returning()

  const created = inserted[0]
  if (!created) {
    const [raced] = await db
      .select()
      .from(dailyQuestionAttempts)
      .where(
        and(
          eq(dailyQuestionAttempts.userId, auth.userId),
          or(eq(dailyQuestionAttempts.questionId, question.id), eq(dailyQuestionAttempts.date, question.date)),
        ),
      )
      .limit(1)
    return {
      question: toView(question, raced ?? null),
      xpAwarded: 0,
      gemsAwarded: 0,
      alreadyAnswered: true,
    }
  }

  const sourceKey = dailyQuestionSourceKey(question.date)
  const description = correct ? 'Question of the day (correct)' : 'Question of the day'

  await db
    .insert(xpTransactions)
    .values({
      userId: auth.userId,
      amount: xp,
      source: 'daily_question',
      sourceKey,
      description,
    })
    .onConflictDoNothing()

  const progression = await syncUserProgression(db, auth.userId)

  if (gems > 0) {
    await awardGems(db, auth.userId, [
      {
        amount: gems,
        source: 'daily_question',
        sourceKey,
        description,
      },
    ])
  }

  await tryCheckGemMilestones(db, auth.userId)

  return {
    question: toView(question, created),
    xpAwarded: xp,
    gemsAwarded: gems,
    alreadyAnswered: false,
    progression,
  }
}
