import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { BlogCommentsSection } from './BlogCommentsSection'
import { ToastProvider } from '@/components/ui/ToastProvider'
import { authClient } from '@/lib/auth-client'
import { getBlogCommentsFn, createBlogCommentFn, getUserProfileFn } from '@/lib/server/api'
import { set3DSupportForTests } from '@/lib/avatar3d-support'

const requestStill3D = vi.hoisted(() => vi.fn(() => new Promise<string | null>(() => {})))
vi.mock('@/lib/avatar3d-portrait-queue', () => ({ requestStill3D, readyStill3D: () => null }))

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: vi.fn(),
  },
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, params, ...props }: any) => (
    <a href={params?.profileId ? `/member/${params.profileId}` : to} {...props}>
      {children}
    </a>
  ),
  useRouter: () => ({ navigate: vi.fn(), preloadRoute: vi.fn(), invalidate: vi.fn() }),
}))

vi.mock('@/lib/jwt', () => ({
  getAuthJWTToken: vi.fn().mockResolvedValue('mock-jwt'),
}))

vi.mock('@/components/TurnstileWidget', () => ({
  TurnstileWidget: React.forwardRef(({ onVerify }: { onVerify?: (token: string) => void }, _ref) => {
    React.useEffect(() => {
      onVerify?.('turnstile-ok')
    }, [onVerify])
    return <div data-testid="turnstile-widget" />
  }),
}))

vi.mock('@/lib/server/api', () => ({
  getUserProfileFn: vi.fn().mockResolvedValue(null),
  getBlogCommentsFn: vi.fn(),
  createBlogCommentFn: vi.fn(),
}))

describe('BlogCommentsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    set3DSupportForTests(true)
    vi.mocked(getUserProfileFn).mockResolvedValue(null)
    vi.mocked(getBlogCommentsFn).mockResolvedValue([
      {
        id: 'comment-1',
        postId: 'post-100',
        userId: 'user-1',
        authorName: 'Initiate #99',
        authorAvatar: '/images/stage1_larva.png',
        authorStage: 2,
        content: 'This transmission was profoundly enlightening.',
        createdAt: '2026-08-03T12:00:00Z',
      },
    ])
  })

  it('renders guest authorization lock box when user is unauthenticated', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({ data: null, isPending: false } as any)

    render(<ToastProvider><BlogCommentsSection postSlug="post-100" /></ToastProvider>)

    expect(screen.getByRole('heading', { name: /Comments/ })).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText('Sign in to join the discussion.')).toBeInTheDocument()
    })

    expect(screen.getByRole('button', { name: 'Sign in / Join' })).toBeInTheDocument()
    expect(screen.getByText('This transmission was profoundly enlightening.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Initiate #99' })).toHaveAttribute('href', '/member/user-1')
  })

  it('holds the lock box for the first-paint empty session shape', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({ data: null } as any)

    render(<ToastProvider><BlogCommentsSection postSlug="post-100" /></ToastProvider>)

    expect(screen.getByTestId('blog-comments-auth-skeleton')).toBeInTheDocument()
    expect(screen.queryByText('Sign in to join the discussion.')).not.toBeInTheDocument()
  })

  it('renders interactive HUD comment form when user is authenticated', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: {
        user: { id: 'usr-1', name: 'Ascendant Pilot', email: 'pilot@benthic.org' },
      },
    } as any)

    render(<ToastProvider><BlogCommentsSection postSlug="post-100" /></ToastProvider>)

    fireEvent.click(await screen.findByTestId('blog-comment-open'))

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Write a comment...')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Post comment/i })).toBeInTheDocument()
    })
  })

  it('enforces character minimum guardrail error on submit', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: {
        user: { id: 'usr-1', name: 'Ascendant Pilot', email: 'pilot@benthic.org' },
      },
    } as any)

    render(<ToastProvider><BlogCommentsSection postSlug="post-100" /></ToastProvider>)

    fireEvent.click(await screen.findByTestId('blog-comment-open'))
    const textarea = await screen.findByPlaceholderText('Write a comment...')
    fireEvent.change(textarea, { target: { value: 'hi' } })

    const transmitBtn = screen.getByRole('button', { name: /Post comment/i })
    expect(transmitBtn).toBeDisabled()
  })

  it('submits valid comment successfully for registered user', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: {
        user: { id: 'usr-1', name: 'Ascendant Pilot', email: 'pilot@benthic.org' },
      },
    } as any)

    vi.mocked(createBlogCommentFn).mockResolvedValue({
      id: 'comment-new',
      postId: 'post-100',
      userId: 'usr-1',
      authorName: 'Ascendant Pilot',
      authorAvatar: '/images/stage1_larva.png',
      authorStage: 4,
      content: 'A thrilling bio-silicon perspective!',
      createdAt: new Date().toISOString(),
    })

    render(<ToastProvider><BlogCommentsSection postSlug="post-100" /></ToastProvider>)

    fireEvent.click(await screen.findByTestId('blog-comment-open'))
    const textarea = await screen.findByPlaceholderText('Write a comment...')
    fireEvent.change(textarea, { target: { value: 'A thrilling bio-silicon perspective!' } })

    const submitBtn = screen.getByRole('button', { name: /Post comment/i })
    expect(submitBtn).not.toBeDisabled()

    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(createBlogCommentFn).toHaveBeenCalledWith({
        data: expect.objectContaining({
          postSlug: 'post-100',
          content: 'A thrilling bio-silicon perspective!',
          userId: 'usr-1',
          turnstileToken: 'turnstile-ok',
        }),
      })
      expect(screen.getByText('A thrilling bio-silicon perspective!')).toBeInTheDocument()
      expect(screen.getByText('Comment posted.')).toBeInTheDocument()
    })
  })

  it('shows the member 3D character instead of Google OAuth photo in collapsed and expanded comment composers', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: {
        user: {
          id: 'usr-google-1',
          name: 'Google User',
          email: 'google@example.com',
          image: 'https://lh3.googleusercontent.com/a/oauth-photo.jpg',
        },
      },
      isPending: false,
    } as any)

    vi.mocked(getUserProfileFn).mockResolvedValue({
      id: 'usr-google-1',
      handle: 'shell_scribe',
      larvaId: null,
      avatarConfig: { style: 'critters', seed: 'scribe-shell', race: 'crab', shellColor: 'jade' },
    } as any)

    const { container } = render(<ToastProvider><BlogCommentsSection postSlug="post-100" /></ToastProvider>)

    const collapsedBtn = await screen.findByTestId('blog-comment-open')
    await waitFor(() => {
      expect(collapsedBtn.querySelector('[data-renderer="3d"]')).not.toBeNull()
    })
    expect(container.querySelector('img[src*="googleusercontent"]')).toBeNull()
    expect(requestStill3D).toHaveBeenCalledWith(
      expect.objectContaining({ seed: 'scribe-shell', race: 'crab', shellColor: 'jade' }),
      128,
      'portrait',
      expect.any(AbortSignal),
    )

    fireEvent.click(collapsedBtn)
    const form = await screen.findByTestId('blog-comment-form')
    expect(form.querySelector('[data-renderer="3d"]')).not.toBeNull()
    expect(container.querySelector('img[src*="googleusercontent"]')).toBeNull()
  })
})
