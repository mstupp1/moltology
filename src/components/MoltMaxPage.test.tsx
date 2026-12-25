import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MoltMaxPage } from './MoltMaxPage'
import { authClient } from '@/lib/auth-client'
import { ToastProvider } from '@/components/ui/ToastProvider'
import { readGuestProgress } from '@/lib/guest-progress'

const mockNavigate = vi.fn()
const mockUpdateUserStats = vi.hoisted(() => vi.fn().mockResolvedValue({}))

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mockNavigate,
  useRouter: () => ({ navigate: vi.fn(), preloadRoute: vi.fn(), invalidate: vi.fn() }),
  useLocation: () => ({ pathname: '/moltmax' }),
  Link: ({ children, to, ...props }: any) => <a href={to} {...props}>{children}</a>,
}))

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: vi.fn(() => ({ data: null, isPending: false })),
    signOut: vi.fn(),
  },
}))

vi.mock('@/lib/server/api', () => ({
  updateUserStatsFn: mockUpdateUserStats,
  getUserProfileFn: vi.fn(),
}))

const renderPage = () => render(<ToastProvider><MoltMaxPage /></ToastProvider>)

const answerCurrentQuestion = () => {
  const choices = screen.getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'))
  fireEvent.click(choices[0])
  fireEvent.click(screen.getByRole('button', { name: /next question|enter next chamber|reveal my clearance/i }))
}

describe('MoltMaxPage', () => {
  beforeEach(() => {
    mockNavigate.mockClear()
    mockUpdateUserStats.mockClear()
    localStorage.clear()
    vi.mocked(authClient.useSession).mockReturnValue({ data: null, isPending: false } as any)
  })

  it('renders a commanding audit hero and five-vector promise', () => {
    renderPage()
    expect(screen.getByText(/Measure the shell/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /take the moltmax quiz/i })).toBeInTheDocument()
    for (const name of [/Pincer Torque/i, /Synaptic Speed/i, /Ecdysis Shedding/i, /Depth Composure/i]) {
      expect(screen.getByRole('button', { name, expanded: false })).toBeInTheDocument()
    }
    expect(screen.getByRole('button', { name: /Carapace Resilience/i, expanded: true })).toBeInTheDocument()
  })

  it('shows each vector and its three questions when picked from the list', () => {
    renderPage()
    const depth = screen.getByRole('button', { name: /Depth Composure/i })
    fireEvent.click(depth)
    expect(depth).toHaveAttribute('aria-expanded', 'true')
    const panel = screen.getByRole('region', { name: /Depth Composure/i })
    expect(panel).toHaveTextContent(/calm|steady/i)
    expect(panel.querySelectorAll('ol > li')).toHaveLength(3)
    expect(screen.getByRole('button', { name: /Carapace Resilience/i })).toHaveAttribute('aria-expanded', 'false')

    fireEvent.keyDown(depth, { key: 'ArrowDown' })
    expect(screen.getByRole('button', { name: /Carapace Resilience/i })).toHaveAttribute('aria-expanded', 'true')
  })

  it('moves through the fifteen-question chamber flow and reveals a clearance', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /take the moltmax quiz/i }))
    expect(screen.getByText(/sharp criticism lands/i)).toBeInTheDocument()
    expect(screen.getByText('01 / 15')).toBeInTheDocument()

    for (let question = 0; question < 15; question += 1) answerCurrentQuestion()

    expect(screen.getByRole('heading', { name: /your shell has spoken/i })).toBeInTheDocument()
    expect(screen.getByText(/Moltmax (score|index)/i)).toBeInTheDocument()
    expect(screen.getByText(/Five-(trait|vector) profile/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /export png/i })).toBeInTheDocument()
  }, 10000)

  it('supports back navigation before leaving the current audit', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /take the moltmax quiz/i }))
    answerCurrentQuestion()
    expect(screen.getByText(/when a clear decision/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^back$/i }))
    expect(screen.getByText(/sharp criticism lands/i)).toBeInTheDocument()
  })

  it('supports agreement scale interaction on agreement scale questions', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /take the moltmax quiz/i }))
    // Move to Question 2 (Likert format)
    answerCurrentQuestion()
    expect(screen.getByText(/02 ·/i)).toBeInTheDocument()
    
    // Next stays locked until a point on the scale is chosen
    expect(screen.getByRole('button', { name: /next question/i })).toBeDisabled()

    // Click Strongly Agree step
    fireEvent.click(screen.getByRole('button', { name: /^Strongly Agree$/i }))
    
    // Strongly Agree should be selected in the active alignment readout
    expect(screen.getAllByText(/STRONGLY AGREE/i).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('button', { name: /next question/i })).not.toBeDisabled()
  })

  it('navigates to the canonical guide from hero promotions', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /read moltmaxxing guide/i }))
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/moltmaxxing' })
  })

  it('persists the complete clearance payload for an authenticated user', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({ data: { user: { id: 'user-1' } } } as any)
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /take the moltmax quiz/i }))
    for (let question = 0; question < 15; question += 1) answerCurrentQuestion()

    fireEvent.click(screen.getByRole('button', { name: /save (to profile|signal to core)/i }))

    await waitFor(() => expect(mockUpdateUserStats).toHaveBeenCalledWith({
      data: expect.objectContaining({
        moltmaxScore: expect.any(Number),
        moltmaxClearance: expect.stringMatching(/^[A-Z]-[1-3]$/),
        moltmaxStage: expect.stringContaining('STAGE'),
        moltmaxDimensionScores: expect.objectContaining({ shellHardness: expect.any(Number) }),
      }),
    }))
  })

  it('keeps a guest audit on this device and marks it for saving when they choose to sign up', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /take the moltmax quiz/i }))
    for (let question = 0; question < 15; question += 1) answerCurrentQuestion()

    const stored = readGuestProgress().audit
    expect(Object.keys(stored?.answers ?? {})).toHaveLength(15)
    expect(stored?.saveRequested).toBe(false)
    expect(screen.getByText(/join free within 7 days/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /create a free account to save/i }))
    expect(readGuestProgress().audit?.saveRequested).toBe(true)
    expect(mockUpdateUserStats).not.toHaveBeenCalled()
  }, 10000)

  it('does not keep a guest copy for a signed-in member', () => {
    vi.mocked(authClient.useSession).mockReturnValue({ data: { user: { id: 'user-1' } } } as any)
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /take the moltmax quiz/i }))
    for (let question = 0; question < 15; question += 1) answerCurrentQuestion()
    expect(readGuestProgress().audit).toBeUndefined()
  }, 10000)
})
