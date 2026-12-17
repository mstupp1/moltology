import { experimental_evaluate as evaluate, type Experimental_EvaluationQuestion } from 'ai'

/**
 * Shared decision model on Vercel AI Gateway. Defaults to Google Gemini Decision 2
 * (~$0.10/M input tokens, $0 output, 262K context, `has_no_training: true`).
 * MODERATION_MODEL_ID overrides the default model.
 */
export const DEFAULT_DECISION_MODEL_ID = 'google/gemini-decision-2'

export const MODERATION_MODEL_ID =
  (typeof process !== 'undefined' && process.env.MODERATION_MODEL_ID?.trim()) || DEFAULT_DECISION_MODEL_ID

/** Keeps evaluation inputs bounded inside a compact request size. */
export const DECISION_STATE_MAX_CHARS = 12_000

export function clampDecisionText(text: string, max: number = DECISION_STATE_MAX_CHARS): string {
  return text.length > max ? text.slice(0, max) : text
}

export function stateLength(state: string | Record<string, string>): number {
  if (typeof state === 'string') return state.length
  return Object.values(state).reduce((sum, value) => sum + value.length, 0)
}

/** Preflight budget. A miss falls open to the local checks. */
export const DECISION_TIMEOUT_MS = 1_200

/** Act only on a clear yes. 0.8 itself stays on the allow side. */
export const DECISION_HIGH_CONFIDENCE = 0.8

export function exceedsDecisionConfidence(
  probability: number | undefined,
  threshold: number = DECISION_HIGH_CONFIDENCE,
): boolean {
  return typeof probability === 'number' && Number.isFinite(probability) && probability > threshold
}

export function decisionEvaluationSkipped(): boolean {
  return process.env.VITEST === 'true'
}

type EvaluationQuestions = Record<string, Experimental_EvaluationQuestion>

/**
 * One decision-model round trip. Defaults `disallowPromptTraining` to true so the gateway
 * only routes to `has_no_training` endpoints. Returns null when the gateway is down, times
 * out, or the call is skipped under Vitest (pass `evaluate` in unit tests instead).
 */
export async function evaluateDecision<QUESTIONS extends EvaluationQuestions>(args: {
  state: string | Record<string, string>
  questions: QUESTIONS
  model?: string
  timeoutMs?: number
  disallowPromptTraining?: boolean
}): Promise<{ answers: { [ID in keyof QUESTIONS]: unknown } } | null> {
  if (decisionEvaluationSkipped()) return null

  const disallowPromptTraining = args.disallowPromptTraining ?? true

  try {
    const result = await evaluate({
      model: args.model ?? MODERATION_MODEL_ID,
      state: args.state,
      questions: args.questions,
      ...(disallowPromptTraining ? { providerOptions: { gateway: { disallowPromptTraining: true } } } : {}),
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(args.timeoutMs ?? DECISION_TIMEOUT_MS),
      // No zeroDataRetention flag: the gateway rejects it on the Hobby plan,
      // which made every evaluation fail open.
    })
    return { answers: result.answers }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown error'
    console.warn(`[decision] Evaluation unavailable: ${message}`)
    return null
  }
}
