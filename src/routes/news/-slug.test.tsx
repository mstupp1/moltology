import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { ToastProvider } from '@/components/ui/ToastProvider'
import { SAMPLE_POSTS } from '@/lib/__fixtures__/blog-posts'

// Mock TanStack Router
const mockUseLoaderData = vi.fn()
const mockNavigate = vi.fn()

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (config: any) => ({
    ...config,
    options: config,
    useLoaderData: () => mockUseLoaderData(),
  }),
  useLoaderData: () => mockUseLoaderData(),
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/news/ai-learning-ascension-manifesto' }),
  useRouter: () => ({ navigate: vi.fn(), preloadRoute: vi.fn(), invalidate: vi.fn() }),
  Link: ({ children, to, ...props }: any) => <a href={to} {...props}>{children}</a>,
}))

// Mock API functions
vi.mock('@/lib/server/api', () => ({
  getUserProfileFn: vi.fn().mockResolvedValue(null),
  getBlogPostBySlugFn: vi.fn(),
  getBlogCommentsFn: vi.fn().mockResolvedValue([]),
  createBlogCommentFn: vi.fn(),
}))

// Mock authClient
vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: () => ({ data: null, isPending: false }),
  },
}))

import { Route } from './$slug'
const NewsPostDetail = Route.options.component!

describe('NewsPostDetail ($slug.tsx) Route Component', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders 404 not-found card when post is null', async () => {
    mockUseLoaderData.mockReturnValue(null)
    render(<NewsPostDetail />)

    expect(await screen.findByText('Story not found', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('Back to MoltNation News')).toBeInTheDocument()
  })

  it('renders article headline, subtitle, author, share trigger, and benthic conversion CTA for a valid post', async () => {
    const post = { ...SAMPLE_POSTS[0], related: SAMPLE_POSTS.slice(1, 3) }
    mockUseLoaderData.mockReturnValue(post)
    render(<ToastProvider><NewsPostDetail /></ToastProvider>)

    const headline = await screen.findByRole('heading', { level: 1, name: 'The 2026 Moltmaxxing Protocol' }, { timeout: 5000 })
    expect(headline).toBeInTheDocument()
    expect(screen.getByText('Why Elite AI Operators Are Shedding Biological Constraints')).toBeInTheDocument()
    expect(within(headline.closest('header')!).getByText(post.authorName)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^share$/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /build a calmer way to work/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /more from moltnation news/i })).toBeInTheDocument()
  })
})
