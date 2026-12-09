import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { QuizQuestionPublic } from '@/lib/quiz'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...props }: any) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}))

import { QuizRunner } from './QuizRunner'

const singleQuestion: QuizQuestionPublic[] = [
  {
    id: 'q1',
    prompt: 'Why did the arm pull the boba cup back before sealing?',
    choices: [
      'To test the sealer clamp pressure',
      'To top up a short fill while the lid was still open',
      'To reset the camera exposure',
    ],
    source: { label: 'Read: Can the Robot Fix a Short Pour?', href: '/news/embodied-ai-boba-test' },
  },
]

const multiQuestions: QuizQuestionPublic[] = [
  {
    id: 'q1',
    prompt: 'First question',
    choices: ['Alpha', 'Beta'],
    source: { label: 'Read: Synthetic Carcinization', href: '/codex/scr-012' },
  },
  {
    id: 'q2',
    prompt: 'Second question',
    choices: ['Gamma', 'Delta'],
    source: { label: 'External research report', href: 'https://example.com/report' },
  },
]

describe('QuizRunner', () => {
  it('omits numeric prefixes in single mode, shows source links, and enables submit once answered', () => {
    const onSelect = vi.fn()
    const onSubmit = vi.fn()

    const { rerender } = render(
      <QuizRunner
        questions={singleQuestion}
        answers={{}}
        onSelect={onSelect}
        onSubmit={onSubmit}
        submitLabel="Submit answer"
      />,
    )

    expect(screen.queryByText(/^1\.$/)).not.toBeInTheDocument()
    const sourceLink = screen.getByRole('link', { name: 'Read: Can the Robot Fix a Short Pour?' })
    expect(sourceLink).toHaveAttribute('href', '/news/embodied-ai-boba-test')
    expect(sourceLink).not.toHaveAttribute('target')

    const submit = screen.getByRole('button', { name: 'Submit answer' })
    expect(submit).toBeDisabled()

    fireEvent.click(screen.getByLabelText('To top up a short fill while the lid was still open'))
    expect(onSelect).toHaveBeenCalledWith('q1', 1)

    rerender(
      <QuizRunner
        questions={singleQuestion}
        answers={{ q1: 1 }}
        onSelect={onSelect}
        onSubmit={onSubmit}
        submitLabel="Submit answer"
      />,
    )

    expect(submit).toBeEnabled()
    fireEvent.click(submit)
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('shows numbered prefixes, internal/external source links, and review feedback in multi mode', () => {
    render(
      <QuizRunner
        questions={multiQuestions}
        answers={{ q1: 0, q2: 0 }}
        onSelect={vi.fn()}
        onSubmit={vi.fn()}
        mode="multi"
        reviews={[
          { id: 'q1', selectedIndex: 0, correctIndex: 0, correct: true, explanation: 'Alpha is right.' },
          { id: 'q2', selectedIndex: 0, correctIndex: 1, correct: false, explanation: 'Delta is right.' },
        ]}
      />,
    )

    expect(screen.getByText('1.')).toBeInTheDocument()
    expect(screen.getByText('2.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Read: Synthetic Carcinization' })).toHaveAttribute('href', '/codex/scr-012')
    const external = screen.getByRole('link', { name: 'External research report' })
    expect(external).toHaveAttribute('href', 'https://example.com/report')
    expect(external).toHaveAttribute('target', '_blank')
    expect(external).toHaveAttribute('rel', 'noopener noreferrer')

    expect(screen.getByText('Correct.')).toBeInTheDocument()
    expect(screen.getByText('Alpha is right.')).toBeInTheDocument()
    expect(screen.getByText('Not this one.')).toBeInTheDocument()
    expect(screen.getByText('Delta is right.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument()
  })
})
