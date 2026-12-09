import React, { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, CircleHelp } from 'lucide-react'
import { AuthModal } from '@/components/AuthModal'
import { QuizRunner } from '@/components/quiz/QuizRunner'
import { useDailyQuestion } from '@/hooks/useDailyQuestion'
import { DAILY_QUESTION_COPY } from '@/lib/daily-question'
import type { QuizAnswerReview, QuizQuestionPublic } from '@/lib/quiz'
import { cn } from '@/lib/utils'

const CARD_SHELL = 'rounded-card border border-line-subtle bg-surface-1 hud-sheen shadow-sheen-inset'
const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow'

function formatRewardSummary(xp: number, gems: number): string {
  const parts = [`+${xp} XP`]
  if (gems > 0) parts.push(`+${gems} ${gems === 1 ? 'Gem' : 'Gems'}`)
  return parts.join(' · ')
}

export function DailyQuestionCard({ surface }: { surface: 'dashboard' | 'academy' }) {
  const { question, isLoading, isGuest, isSubmitting, submitAnswer } = useDailyQuestion()
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [answeredThisSession, setAnsweredThisSession] = useState(false)
  const [reviewExpanded, setReviewExpanded] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)

  const quizQuestions = useMemo<QuizQuestionPublic[]>(() => {
    if (!question) return []
    return [
      {
        id: question.id,
        prompt: question.prompt,
        choices: question.choices,
        source: question.source,
      },
    ]
  }, [question])

  const reviews = useMemo<QuizAnswerReview[] | null>(() => {
    if (!question?.attempt) return null
    return [
      {
        id: question.id,
        selectedIndex: question.attempt.selectedIndex,
        correctIndex: question.attempt.correctIndex,
        correct: question.attempt.correct,
        explanation: question.attempt.explanation,
      },
    ]
  }, [question])

  if (isLoading || !question) return null

  const attempt = question.attempt
  const isCollapsed = Boolean(attempt) && !answeredThisSession && !reviewExpanded

  if (isCollapsed && attempt) {
    const rewardText = formatRewardSummary(attempt.xpAwarded, attempt.gemsAwarded)
    return (
      <section
        aria-label={DAILY_QUESTION_COPY.title}
        data-testid="daily-question-card"
        data-surface={surface}
        data-state="collapsed"
        className={cn(CARD_SHELL, 'px-3 py-2.5 sm:px-4 sm:py-3 flex flex-wrap items-center justify-between gap-2')}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <CircleHelp className="w-4 h-4 text-cyan-glow shrink-0" aria-hidden="true" />
          <h2 className="font-grotesk text-sm font-semibold text-ink">{DAILY_QUESTION_COPY.title}</h2>
          <span className="rounded-chip bg-surface-2 px-1.5 py-0.5 text-2xs font-medium text-ink-muted">
            {question.categoryLabel}
          </span>
          <span className="text-xs text-ink-muted">
            <span className={attempt.correct ? 'font-medium text-emerald-500' : 'font-medium text-ink-body'}>
              {attempt.correct ? 'Correct' : 'Answered'}
            </span>
            {' · '}
            {rewardText}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setReviewExpanded(true)}
          className={cn(
            'inline-flex items-center gap-1 min-h-8 px-2.5 -mr-1.5 rounded-control text-xs font-medium text-cyan-glow hover:bg-surface-2 transition-colors',
            FOCUS_RING,
          )}
        >
          <span>{DAILY_QUESTION_COPY.reviewAnswer}</span>
          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </section>
    )
  }

  const handleSubmit = async () => {
    if (isGuest) {
      setAuthOpen(true)
      return
    }
    const selectedIndex = answers[question.id]
    if (!Number.isInteger(selectedIndex)) return
    const result = await submitAnswer(selectedIndex)
    if (result) {
      setAnsweredThisSession(true)
      setReviewExpanded(true)
    }
  }

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <CircleHelp className="w-4 h-4 text-cyan-glow shrink-0" aria-hidden="true" />
        <h2 className="font-grotesk text-sm font-semibold text-ink">{DAILY_QUESTION_COPY.title}</h2>
        <span className="rounded-chip bg-surface-2 px-1.5 py-0.5 text-2xs font-medium text-ink-muted">
          {question.categoryLabel}
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {attempt ? (
          <>
            <span className="text-xs text-ink-muted">
              <span className={attempt.correct ? 'font-medium text-emerald-500' : 'font-medium text-ink-body'}>
                {attempt.correct ? 'Correct' : 'Answered'}
              </span>
              {' · '}
              {formatRewardSummary(attempt.xpAwarded, attempt.gemsAwarded)}
            </span>
            <button
              type="button"
              onClick={() => {
                setAnsweredThisSession(false)
                setReviewExpanded(false)
              }}
              className={cn(
                'inline-flex items-center gap-1 min-h-8 px-2 -mr-2 rounded-control text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors',
                FOCUS_RING,
              )}
            >
              <span>{DAILY_QUESTION_COPY.hideReview}</span>
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </>
        ) : (
          <span className="text-2xs text-ink-muted">{DAILY_QUESTION_COPY.rewardHint}</span>
        )}
      </div>
    </div>
  )

  const footer = attempt ? (
    <div className="pt-2 border-t border-line-subtle">
      <p className="text-2xs text-ink-muted">{DAILY_QUESTION_COPY.hardTaskCreditNote}</p>
    </div>
  ) : null

  return (
    <>
      <section
        aria-label={DAILY_QUESTION_COPY.title}
        data-testid="daily-question-card"
        data-surface={surface}
        data-state={attempt ? 'reviewed' : 'open'}
        className={cn(CARD_SHELL, 'p-3 sm:p-4')}
      >
        <QuizRunner
          questions={quizQuestions}
          answers={answers}
          onSelect={(questionId, choiceIndex) =>
            setAnswers((current) => ({ ...current, [questionId]: choiceIndex }))
          }
          reviews={reviews}
          mode="single"
          busy={isSubmitting}
          submitLabel={isGuest ? DAILY_QUESTION_COPY.guestSubmitLabel : DAILY_QUESTION_COPY.submitLabel}
          submittingLabel={DAILY_QUESTION_COPY.submittingLabel}
          onSubmit={handleSubmit}
          submitTestId="daily-question-submit"
          header={header}
          footer={footer}
          className="space-y-3"
        />
      </section>

      {isGuest ? <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} initialMode="signup" /> : null}
    </>
  )
}
