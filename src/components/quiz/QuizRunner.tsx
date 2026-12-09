import React from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRight, BookOpen, Check, ExternalLink, X } from 'lucide-react'
import { HudButton } from '@/components/ui/HudButton'
import type { QuizAnswerReview, QuizQuestionPublic, QuizSourceLink } from '@/lib/quiz'
import { cn } from '@/lib/utils'

const SOURCE_LINK_CLASS =
  'inline-flex items-center gap-1.5 text-xs font-medium text-cyan-glow hover:text-cyan-hover rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow'

function QuizSourceLinkView({ source }: { source: QuizSourceLink }) {
  const isExternal = source.external ?? !source.href.startsWith('/')
  if (!isExternal) {
    return (
      <Link to={source.href as '/news'} className={SOURCE_LINK_CLASS}>
        <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{source.label}</span>
        <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      </Link>
    )
  }
  return (
    <a href={source.href} target="_blank" rel="noopener noreferrer" className={SOURCE_LINK_CLASS}>
      <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{source.label}</span>
      <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
    </a>
  )
}

export interface QuizRunnerProps {
  questions: QuizQuestionPublic[]
  answers: Record<string, number>
  onSelect: (questionId: string, choiceIndex: number) => void
  reviews?: QuizAnswerReview[] | null
  mode?: 'single' | 'multi'
  choiceLayout?: 'grid' | 'stack'
  busy?: boolean
  disabled?: boolean
  submitLabel?: string
  submittingLabel?: string
  onSubmit: () => void | Promise<void>
  header?: React.ReactNode
  footer?: React.ReactNode
  ariaLabel?: string
  hideSubmitWhenReviewed?: boolean
  submitTestId?: string
  className?: string
}

/**
 * Shared multiple-choice quiz runner used across Molt Academy quizzes and Question of the Day.
 */
export function QuizRunner({
  questions,
  answers,
  onSelect,
  reviews = null,
  mode,
  choiceLayout = 'grid',
  busy = false,
  disabled = false,
  submitLabel = 'Submit',
  submittingLabel = 'Submitting…',
  onSubmit,
  header,
  footer,
  ariaLabel,
  hideSubmitWhenReviewed = true,
  submitTestId,
  className,
}: QuizRunnerProps) {
  const resolvedMode = mode ?? (questions.length === 1 ? 'single' : 'multi')
  const hasReviews = Boolean(reviews && reviews.length > 0)
  const reviewMap = React.useMemo(() => {
    const map = new Map<string, QuizAnswerReview>()
    for (const r of reviews ?? []) map.set(r.id, r)
    return map
  }, [reviews])

  const allAnswered =
    questions.length > 0 && questions.every((question) => Number.isInteger(answers[question.id]))
  const showSubmit = !hasReviews || !hideSubmitWhenReviewed

  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy || disabled || !allAnswered || (hasReviews && hideSubmitWhenReviewed)) return
    void onSubmit()
  }

  return (
    <form
      onSubmit={handleFormSubmit}
      aria-label={ariaLabel}
      className={cn('space-y-4', className)}
    >
      {header}

      {questions.map((question, questionIndex) => {
        const review = reviewMap.get(question.id)
        const selectedForQuestion = review?.selectedIndex ?? answers[question.id]
        const isReviewed = Boolean(review)

        return (
          <fieldset key={question.id} className="space-y-2.5" disabled={disabled || isReviewed}>
            <legend
              className={cn(
                'text-ink font-semibold leading-snug',
                resolvedMode === 'single' ? 'text-sm sm:text-md' : 'text-sm',
                !question.context && !question.source && 'mb-2',
              )}
            >
              {resolvedMode === 'multi' ? (
                <span className="text-ink-muted tabular-nums mr-1.5">{questionIndex + 1}.</span>
              ) : null}
              {question.prompt}
            </legend>

            {question.context ? (
              <p className="text-xs text-ink-body leading-relaxed">{question.context}</p>
            ) : null}

            {question.source ? (
              <div>
                <QuizSourceLinkView source={question.source} />
              </div>
            ) : null}

            <div
              className={cn(
                'grid gap-2',
                choiceLayout === 'stack' ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2',
              )}
            >
              {question.choices.map((choice, choiceIndex) => {
                const selected = selectedForQuestion === choiceIndex
                const isCorrect = review ? review.correctIndex === choiceIndex : false
                const isWrongPick = review ? selected && !review.correct : false

                return (
                  <label
                    key={`${question.id}-${choiceIndex}`}
                    className={cn(
                      'relative flex items-start gap-2.5 rounded-control border px-3 py-2.5 text-sm transition-[background-color,border-color,box-shadow] duration-150',
                      'has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cyan-glow',
                      isReviewed
                        ? isCorrect
                          ? 'border-emerald-500/60 bg-emerald-500/10 text-ink cursor-default'
                          : isWrongPick
                            ? 'border-crimson-aggro/60 bg-crimson-aggro/10 text-ink cursor-default'
                            : 'border-line-subtle text-ink-muted cursor-default'
                        : selected
                          ? 'border-transparent bg-surface-3 shadow-nav-current text-ink cursor-pointer'
                          : 'border-line-subtle text-ink-body hover:bg-surface-2 hover:border-line cursor-pointer',
                      disabled && !isReviewed && 'opacity-70 cursor-not-allowed',
                    )}
                  >
                    <input
                      type="radio"
                      name={`quiz-question-${question.id}`}
                      className="sr-only"
                      checked={selected}
                      onChange={() => onSelect(question.id, choiceIndex)}
                    />
                    {isReviewed && isCorrect ? (
                      <span
                        className="mt-0.5 flex w-4 h-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-500"
                        aria-hidden="true"
                      >
                        <Check className="w-3 h-3" />
                      </span>
                    ) : isReviewed && isWrongPick ? (
                      <span
                        className="mt-0.5 flex w-4 h-4 shrink-0 items-center justify-center rounded-full bg-crimson-aggro/20 text-crimson-text"
                        aria-hidden="true"
                      >
                        <X className="w-3 h-3" />
                      </span>
                    ) : (
                      <span
                        className={cn(
                          'mt-0.5 flex w-4 h-4 shrink-0 items-center justify-center rounded-full border',
                          selected ? 'border-cyan-glow' : 'border-line',
                        )}
                        aria-hidden="true"
                      >
                        {selected ? <span className="w-2 h-2 rounded-full bg-cyan-glow" /> : null}
                      </span>
                    )}
                    <span className="leading-snug">{choice}</span>
                  </label>
                )
              })}
            </div>

            {review ? (
              <p
                className={cn(
                  'text-xs leading-relaxed pt-0.5',
                  review.correct ? 'text-emerald-500' : 'text-crimson-text',
                )}
              >
                <span className="font-semibold">{review.correct ? 'Correct.' : 'Not this one.'}</span>{' '}
                {review.explanation ? <span className="text-ink-body">{review.explanation}</span> : null}
              </p>
            ) : null}
          </fieldset>
        )
      })}

      {showSubmit ? (
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-line-subtle">
          <HudButton
            type="submit"
            variant="primary"
            disabled={busy || disabled || !allAnswered}
            data-testid={submitTestId}
          >
            {busy ? submittingLabel : submitLabel}
          </HudButton>
          {footer}
        </div>
      ) : (
        footer ?? null
      )}
    </form>
  )
}
