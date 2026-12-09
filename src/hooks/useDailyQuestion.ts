import { useCallback, useEffect, useState } from 'react'
import { useOptionalToast } from '@/components/ui/ToastProvider'
import { useAuthSession } from '@/hooks/useAuthSession'
import { useDailyAlignment } from '@/hooks/useDailyAlignment'
import { reportAlignmentAction } from '@/lib/alignment-actions'
import { localDateString } from '@/lib/alignment-tasks'
import { DAILY_QUESTION_COPY, type DailyQuestionSubmitResult, type DailyQuestionView } from '@/lib/daily-question'
import { accountKeys, authToken, useAppQuery, useAppQueryClient } from '@/lib/query/account'
import { FRESH } from '@/lib/query/content'
import { getDailyQuestionFn, submitDailyQuestionFn } from '@/lib/server/daily-question-api'

export interface UseDailyQuestionState {
  date: string | null
  question: DailyQuestionView | null
  isLoading: boolean
  isGuest: boolean
  isSubmitting: boolean
  submitAnswer: (selectedIndex: number) => Promise<DailyQuestionSubmitResult | null>
}

export function useDailyQuestion(): UseDailyQuestionState {
  const session = useAuthSession()
  const queryClient = useAppQueryClient()
  const toast = useOptionalToast()?.toast
  const alignment = useDailyAlignment()

  // Resolve the member's local calendar date after mount so SSR and initial client HTML match.
  const [date, setDate] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    setDate(localDateString())
  }, [])

  const userId = session.userId ?? null
  const isGuest = !session.isPending && !userId
  const queryKey = accountKeys.dailyQuestion(userId, date ?? '')

  const query = useAppQuery<DailyQuestionView | null>({
    queryKey,
    queryFn: async () =>
      (await getDailyQuestionFn({
        data: {
          date: date ?? undefined,
          token: await authToken(),
        },
      })) ?? null,
    enabled: Boolean(date) && !session.isPending,
    staleTime: FRESH.panel,
  })

  const submitAnswer = useCallback(
    async (selectedIndex: number): Promise<DailyQuestionSubmitResult | null> => {
      const current = query.data
      if (!date || !current || isGuest || isSubmitting) return null
      setIsSubmitting(true)
      try {
        const result = await submitDailyQuestionFn({
          data: {
            date,
            questionId: current.id,
            selectedIndex,
            token: await authToken(),
          },
        })
        queryClient.setQueryData(queryKey, result.question)
        reportAlignmentAction('skill-development')

        if (!result.alreadyAnswered) {
          if (userId) {
            void queryClient.invalidateQueries({ queryKey: accountKeys.profile(userId) })
            void queryClient.invalidateQueries({ queryKey: accountKeys.wallet(userId) })
          }
          void alignment.refetch?.()

          if (result.gemsAwarded > 0) {
            toast?.success(`+${result.xpAwarded} XP and +${result.gemsAwarded} Chitin Gems`, {
              id: 'daily-question-reward',
            })
          } else {
            toast?.info(`+${result.xpAwarded} XP earned`, {
              id: 'daily-question-reward',
            })
          }
        }

        return result
      } catch {
        toast?.error(DAILY_QUESTION_COPY.submitError, { id: 'daily-question-error' })
        return null
      } finally {
        setIsSubmitting(false)
      }
    },
    [alignment, date, isGuest, isSubmitting, query.data, queryClient, queryKey, toast, userId],
  )

  return {
    date,
    question: query.data ?? null,
    isLoading: !date || session.isPending || query.isLoading,
    isGuest,
    isSubmitting,
    submitAnswer,
  }
}
