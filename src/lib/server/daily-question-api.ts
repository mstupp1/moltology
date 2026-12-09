import { z } from 'zod'
import { createServerFn } from '@tanstack/react-start'
import { authenticatedMiddleware, publicMiddleware } from './functions'

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const authFields = {
  token: z.string().optional(),
  userId: z.string().optional(),
}

export const getDailyQuestionFn = createServerFn({ method: 'GET' })
  .middleware(publicMiddleware)
  .validator((data?: { date?: string; token?: string; userId?: string }) =>
    z
      .object({
        date: dateSchema.optional(),
        ...authFields,
      })
      .optional()
      .parse(data),
  )
  .handler(async (args) => {
    const { getDailyQuestionHandler } = await import('./daily-question')
    return getDailyQuestionHandler(args)
  })

export const submitDailyQuestionFn = createServerFn({ method: 'POST' })
  .middleware(authenticatedMiddleware)
  .validator((data: { date: string; questionId: string; selectedIndex: number; token?: string; userId?: string }) =>
    z
      .object({
        date: dateSchema,
        questionId: z.string().uuid(),
        selectedIndex: z.number().int().min(0).max(12),
        ...authFields,
      })
      .parse(data),
  )
  .handler(async (args) => {
    const { submitDailyQuestionHandler } = await import('./daily-question')
    return submitDailyQuestionHandler(args)
  })
