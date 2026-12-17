import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { DailyQuestionView } from '@/lib/daily-question'

const mockUseDailyQuestion = vi.fn()

vi.mock('@/hooks/useDailyQuestion', () => ({
  useDailyQuestion: () => mockUseDailyQuestion(),
}))

vi.mock('@/components/AuthModal', () => ({
  AuthModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div role="dialog" aria-label="Sign up" /> : null),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...props }: any) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}))

import { DailyQuestionCard } from './DailyQuestionCard'

const BASE_QUESTION: DailyQuestionView = {
  id: '11111111-1111-4111-8111-111111111111',
  date: '2026-12-08',
  slug: 'boba-short-pour-recovery',
  category: 'mix',
  categoryLabel: 'Mixed',
  prompt: 'Why did interrupting the cup seal matter most in the boba test?',
  choices: [
    'To warm the tea before pickup',
    'To fix a short fill while the lid was still open',
    'To measure the shelf depth',
  ],
  source: { label: 'Read the dispatch', href: '/news/embodied-ai-boba-test' },
  attempt: null,
}

describe('DailyQuestionCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders nothing while loading or when no question is scheduled', () => {
    mockUseDailyQuestion.mockReturnValue({
      date: '2026-12-08',
      question: null,
      isLoading: true,
      isGuest: false,
      isSubmitting: false,
      submitAnswer: vi.fn(),
    })
    const { container, rerender } = render(<DailyQuestionCard surface="dashboard" />)
    expect(container).toBeEmptyDOMElement()

    mockUseDailyQuestion.mockReturnValue({
      date: '2026-12-08',
      question: null,
      isLoading: false,
      isGuest: false,
      isSubmitting: false,
      submitAnswer: vi.fn(),
    })
    rerender(<DailyQuestionCard surface="dashboard" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('prompts guests to sign up instead of submitting an answer', () => {
    const submitAnswer = vi.fn()
    mockUseDailyQuestion.mockReturnValue({
      date: '2026-12-08',
      question: BASE_QUESTION,
      isLoading: false,
      isGuest: true,
      isSubmitting: false,
      submitAnswer,
    })

    render(<DailyQuestionCard surface="academy" />)
    fireEvent.click(screen.getByLabelText('To fix a short fill while the lid was still open'))
    fireEvent.click(screen.getByRole('button', { name: 'Sign up to answer' }))

    expect(screen.getByRole('dialog', { name: 'Sign up' })).toBeInTheDocument()
    expect(submitAnswer).not.toHaveBeenCalled()
  })

  it('submits a member answer and keeps the review expanded', async () => {
    const answeredQuestion: DailyQuestionView = {
      ...BASE_QUESTION,
      attempt: {
        selectedIndex: 1,
        correctIndex: 1,
        correct: true,
        explanation: 'Fixing a mistake while it is still open beats sealing a defect.',
        xpAwarded: 20,
        gemsAwarded: 5,
        answeredAt: '2026-12-08T15:00:00.000Z',
      },
    }
    let currentQuestion = BASE_QUESTION
    const submitAnswer = vi.fn(async () => {
      currentQuestion = answeredQuestion
      return {
        question: answeredQuestion,
        xpAwarded: 20,
        gemsAwarded: 5,
        alreadyAnswered: false,
      }
    })

    mockUseDailyQuestion.mockImplementation(() => ({
      date: '2026-12-08',
      question: currentQuestion,
      isLoading: false,
      isGuest: false,
      isSubmitting: false,
      submitAnswer,
    }))

    const { rerender } = render(<DailyQuestionCard surface="dashboard" />)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByTestId('daily-question-card'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Read the dispatch' })).toHaveAttribute(
      'href',
      '/news/embodied-ai-boba-test',
    )
    fireEvent.click(screen.getByLabelText('To fix a short fill while the lid was still open'))
    fireEvent.click(screen.getByTestId('daily-question-submit'))

    await waitFor(() => expect(submitAnswer).toHaveBeenCalledWith(1))
    rerender(<DailyQuestionCard surface="dashboard" />)

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Fixing a mistake while it is still open beats sealing a defect.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Read the dispatch' })).toHaveAttribute(
      'href',
      '/news/embodied-ai-boba-test',
    )
  })

  it('starts collapsed when already answered on mount and toggles review on demand', () => {
    const answeredQuestion: DailyQuestionView = {
      ...BASE_QUESTION,
      attempt: {
        selectedIndex: 0,
        correctIndex: 1,
        correct: false,
        explanation: 'Fixing a mistake while it is still open beats sealing a defect.',
        xpAwarded: 10,
        gemsAwarded: 0,
        answeredAt: '2026-12-08T12:00:00.000Z',
      },
    }

    mockUseDailyQuestion.mockReturnValue({
      date: '2026-12-08',
      question: answeredQuestion,
      isLoading: false,
      isGuest: false,
      isSubmitting: false,
      submitAnswer: vi.fn(),
    })

    render(<DailyQuestionCard surface="dashboard" />)
    const card = screen.getByTestId('daily-question-card')
    expect(card).toHaveAttribute('data-state', 'collapsed')

    fireEvent.click(screen.getByRole('button', { name: /Review answer/ }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Fixing a mistake while it is still open beats sealing a defect.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByTestId('daily-question-card')).toHaveAttribute('data-state', 'collapsed')
  })
})
