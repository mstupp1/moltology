import { describe, it, expect, vi } from 'vitest'
import { experimental_evaluate as evaluate } from 'ai'
vi.mock('ai', () => ({ experimental_evaluate: vi.fn() }))
import {
  DEFAULT_DECISION_MODEL_ID,
  MODERATION_MODEL_ID,
  clampDecisionText,
  evaluateDecision,
  exceedsDecisionConfidence,
} from './decision'

describe('decision evaluation config', () => {
  it('defaults to google/gemini-decision-2', () => {
    expect(DEFAULT_DECISION_MODEL_ID).toBe('google/gemini-decision-2')
    expect(MODERATION_MODEL_ID).toBe(DEFAULT_DECISION_MODEL_ID)
  })

  it('clamps very long state', () => {
    expect(clampDecisionText('a'.repeat(20), 5)).toBe('aaaaa')
    expect(clampDecisionText('short', 5)).toBe('short')
  })

  it('keeps 0.8 on the allow side and flags above 0.8', () => {
    expect(exceedsDecisionConfidence(0.8)).toBe(false)
    expect(exceedsDecisionConfidence(0.81)).toBe(true)
    expect(exceedsDecisionConfidence(undefined)).toBe(false)
  })
})

describe('no-training evaluation routing', () => {
  it('defaults to Gemini Decision 2 with disallowPromptTraining enabled', async () => {
    vi.stubEnv('VITEST', 'false')
    vi.mocked(evaluate).mockResolvedValueOnce({ answers: {} } as any)
    try {
      await evaluateDecision({ state: 'A question', questions: {} })
      expect(evaluate).toHaveBeenCalledWith(expect.objectContaining({
        model: DEFAULT_DECISION_MODEL_ID,
        providerOptions: { gateway: { disallowPromptTraining: true } },
        maxRetries: 0,
      }))
    } finally {
      vi.unstubAllEnvs()
    }
  })
})
