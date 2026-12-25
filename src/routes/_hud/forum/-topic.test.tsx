import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { INITIAL_FORUM_TOPICS } from '../../../lib/forum-seed-data'

const mockUseLoaderData = vi.fn()
const mockUseParams = vi.fn()

const mockRedirect = vi.fn((args: unknown) => {
  const err = new Error('REDIRECT')
  Object.assign(err, args)
  throw err
})

vi.mock('@/components/forum/ForumEditor')

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (config: any) => ({
    ...config,
    options: config,
    useLoaderData: () => mockUseLoaderData(),
    useParams: () => mockUseParams(),
  }),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ navigate: vi.fn(), preloadRoute: vi.fn(), invalidate: vi.fn() }),
  useLocation: () => ({ pathname: '/forum/general-discussion/some-topic' }),
  Link: ({ children, to, params, ...props }: any) => (
    <a href={params?.profileId ? `/member/${params.profileId}` : to} {...props}>
      {children}
    </a>
  ),
  redirect: (args: unknown) => mockRedirect(args),
}))

vi.mock('@/lib/server/api', () => ({
  getUserProfileFn: vi.fn().mockResolvedValue(null),
  getForumTopicDetailFn: vi.fn().mockResolvedValue(null),
  createForumPostFn: vi.fn(),
  updateForumTopicFn: vi.fn(),
  updateForumPostFn: vi.fn(),
  deleteForumTopicFn: vi.fn(),
  deleteForumPostFn: vi.fn(),
  createForumReportFn: vi.fn(),
  toggleForumTopicVoteFn: vi.fn(),
  toggleForumPostVoteFn: vi.fn(),
  searchMembersFn: vi.fn().mockResolvedValue([]),
}))

vi.mock('@/lib/jwt', () => ({
  getAuthJWTToken: vi.fn().mockResolvedValue('a.b.c'),
}))

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: vi.fn(() => ({ data: null, isPending: false })),
  },
}))

// The desktop rail repeats the author and vote; these tests cover the main column.
vi.mock('@/components/forum/ForumThreadRail', () => ({
  ForumThreadRail: () => <div data-testid="forum-thread-rail" />,
  MoreFromBoard: () => null,
}))

import { authClient } from '@/lib/auth-client'
import { getForumTopicDetailFn } from '@/lib/server/api'
import { Route } from './$categorySlug/$topicSlug'
import { FORUM_LOCKED_ERROR } from '../../../lib/community-rules'
const ForumThreadPage = Route.options.component!

/** The editor is loaded on demand, so its textarea can arrive after the composer. */
function loadedTextarea(composer: HTMLElement) {
  return waitFor(() => {
    const textarea = composer.querySelector('textarea')
    if (!textarea) throw new Error('The editor has not loaded yet')
    return textarea
  })
}

describe('ForumThreadPage (/_hud/forum/$categorySlug/$topicSlug)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // clearAllMocks keeps implementations, so one test's topic would load into the next.
    vi.mocked(getForumTopicDetailFn).mockResolvedValue(null as any)
    mockUseParams.mockReturnValue({ categorySlug: 'rules-announcements', topicSlug: 'welcome-to-community-core-directives' })
    vi.mocked(authClient.useSession).mockReturnValue({ data: null, isPending: false } as any)
  })

  it('renders the post title, body, comments, and sign-in prompt', () => {
    const seed = INITIAL_FORUM_TOPICS[0]
    mockUseLoaderData.mockReturnValue({
      topic: {
        ...seed,
        categorySlug: 'rules-announcements',
        categoryName: 'Rules & Directives',
        categoryColor: '#ff5540',
        userId: null,
      },
      posts: [],
    })

    render(<ForumThreadPage />)

    expect(screen.getByRole('heading', { level: 1, name: seed.title })).toBeInTheDocument()
    expect(screen.getByText(/Greetings Initiates/)).toBeInTheDocument()
    expect(screen.getByText('0 replies')).toBeInTheDocument()
    expect(screen.getByText('Sign in to join the discussion.')).toBeInTheDocument()
  })

  it('shows a locked notice instead of the reply composer', () => {
    const seed = INITIAL_FORUM_TOPICS[0]
    mockUseLoaderData.mockReturnValue({
      topic: {
        ...seed,
        isLocked: true,
        categorySlug: 'rules-announcements',
        categoryName: 'Rules & Directives',
        categoryColor: '#ff5540',
        userId: null,
      },
      posts: [],
    })

    render(<ForumThreadPage />)

    expect(screen.getByTestId('forum-thread-locked')).toHaveTextContent(FORUM_LOCKED_ERROR)
    expect(screen.getByTestId('forum-lock-badge')).toBeInTheDocument()
    expect(screen.queryByText('Sign in to join the discussion.')).not.toBeInTheDocument()
    expect(screen.queryByTestId('forum-top-reply-composer')).not.toBeInTheDocument()
  })

  it('holds the sign-in prompt while the session is unresolved', () => {
    vi.mocked(authClient.useSession).mockReturnValue({ data: null } as any)
    const seed = INITIAL_FORUM_TOPICS[0]
    mockUseLoaderData.mockReturnValue({
      topic: {
        ...seed,
        categorySlug: 'rules-announcements',
        categoryName: 'Rules & Directives',
        categoryColor: '#ff5540',
        userId: null,
      },
      posts: [],
    })

    render(<ForumThreadPage />)

    expect(screen.getByTestId('forum-reply-auth-skeleton')).toBeInTheDocument()
    expect(screen.queryByText('Sign in to join the discussion.')).not.toBeInTheDocument()
  })

  it('shows the reply composer when the session user is authenticated', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'authed-user', name: 'Initiate' } },
    } as any)
    vi.mocked(getForumTopicDetailFn).mockResolvedValue(null)

    const seed = INITIAL_FORUM_TOPICS[0]
    mockUseLoaderData.mockReturnValue({
      topic: {
        ...seed,
        categorySlug: 'rules-announcements',
        categoryName: 'Rules & Directives',
        categoryColor: '#ff5540',
        userId: null,
      },
      posts: [],
    })

    render(<ForumThreadPage />)

    fireEvent.click(screen.getByTestId('forum-reply-open'))
    expect(screen.getByTestId('forum-top-reply-composer')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^reply$/i })).toBeInTheDocument()
    expect(screen.queryByText('Sign in to join the discussion.')).not.toBeInTheDocument()
  })

  it('hydrates prior upvotes so already-voted topics stay pressed', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'authed-user', name: 'Initiate' } },
    } as any)

    const seed = INITIAL_FORUM_TOPICS[0]
    const baseTopic = {
      ...seed,
      categorySlug: 'rules-announcements',
      categoryName: 'Rules & Directives',
      categoryColor: '#ff5540',
      userId: null,
      upvotes: 88,
    }
    // Loader has no JWT — omit voted so the client can use session cache / hydrate.
    mockUseLoaderData.mockReturnValue({
      topic: baseTopic,
      posts: [],
    })
    vi.mocked(getForumTopicDetailFn).mockResolvedValue({
      topic: { ...baseTopic, voted: true, upvotes: 88 },
      posts: [],
    })

    render(<ForumThreadPage />)

    await vi.waitFor(() => {
      expect(getForumTopicDetailFn).toHaveBeenCalled()
    })

    const call = vi.mocked(getForumTopicDetailFn).mock.calls[0]?.[0] as any
    expect(call?.data?.trackView).toBe(true)
    expect(call?.data?.token).toBe('a.b.c')

    await vi.waitFor(() => {
      const voteBtn = screen.getByTitle('Remove upvote')
      expect(voteBtn).toHaveAttribute('aria-pressed', 'true')
    })
  })

  it('renders a not-found state when the post is missing', () => {
    mockUseLoaderData.mockReturnValue(null)

    render(<ForumThreadPage />)

    expect(screen.getByText('Post not found')).toBeInTheDocument()
  })

  it('shows member B on the reply and member A on the original post', () => {
    mockUseLoaderData.mockReturnValue({
      topic: {
        id: 'topic-a',
        categoryId: 'cat-1',
        categorySlug: 'moltmaxxing-biometrics',
        categoryName: 'Moltmaxxing & Biometrics',
        categoryColor: '#00ffff',
        userId: 'member-a',
        authorName: 'LARVA UNIT #1111',
        authorAvatar: '/images/stage1_larva.png',
        authorStage: 1,
        title: 'BEST PRACTICES FOR SHELL HARDNESS & PINCER TORQUE GAINS',
        slug: 'shell-hardness-pincer-torque-gains-tips',
        content: 'Thread body from member A.',
        isPinned: false,
        isLocked: false,
        views: 10,
        repliesCount: 1,
        upvotes: 0,
        lastReplyAt: '2026-08-28T19:37:07.000Z',
        createdAt: '2026-08-03T08:30:00.000Z',
      },
      posts: [
        {
          id: 'post-b',
          topicId: 'topic-a',
          parentId: null,
          userId: 'member-b',
          authorName: 'LARVA UNIT #2468',
          authorAvatar: '/images/stage1_larva.png',
          authorStage: 2,
          content: 'Reply body from member B, long enough to count.',
          upvotes: 0,
          createdAt: '2026-08-28T19:37:07.000Z',
        },
      ],
    })

    render(<ForumThreadPage />)

    expect(screen.getByText('LARVA UNIT #1111')).toBeInTheDocument()
    expect(screen.getByText('LARVA UNIT #2468')).toBeInTheDocument()
    expect(screen.getByText('Reply body from member B, long enough to count.')).toBeInTheDocument()
    const replyCard = screen
      .getByText('Reply body from member B, long enough to count.')
      .closest('[data-testid="forum-post-card"]')
    expect(replyCard).toHaveTextContent('LARVA UNIT #2468')
    expect(replyCard).not.toHaveTextContent('LARVA UNIT #1111')
  })

  it('shows claimed designations on the original post and reply', () => {
    mockUseLoaderData.mockReturnValue({
      topic: {
        id: 'topic-a',
        categoryId: 'cat-1',
        categorySlug: 'moltmaxxing-biometrics',
        categoryName: 'Moltmaxxing & Biometrics',
        categoryColor: '#00ffff',
        userId: 'member-a',
        authorName: 'claw_lord',
        authorHandle: 'claw_lord',
        authorAvatar: '/images/stage1_larva.png',
        authorStage: 1,
        title: 'BEST PRACTICES FOR SHELL HARDNESS & PINCER TORQUE GAINS',
        slug: 'shell-hardness-pincer-torque-gains-tips',
        content: 'Thread body from member A.',
        isPinned: false,
        isLocked: false,
        views: 10,
        repliesCount: 1,
        upvotes: 0,
        lastReplyAt: '2026-08-28T19:37:07.000Z',
        createdAt: '2026-08-03T08:30:00.000Z',
      },
      posts: [
        {
          id: 'post-b',
          topicId: 'topic-a',
          parentId: null,
          userId: 'member-b',
          authorName: 'pincer_prime',
          authorHandle: 'pincer_prime',
          authorAvatar: '/images/stage1_larva.png',
          authorStage: 2,
          content: 'Reply body from member B, long enough to count.',
          upvotes: 0,
          createdAt: '2026-08-28T19:37:07.000Z',
        },
      ],
    })

    render(<ForumThreadPage />)

    expect(screen.getByText('claw_lord')).toBeInTheDocument()
    expect(screen.getByText('pincer_prime')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'claw_lord' })).toHaveAttribute('href', '/member/claw_lord')
    expect(screen.getByRole('link', { name: 'pincer_prime' })).toHaveAttribute('href', '/member/pincer_prime')
    expect(screen.queryByText('LARVA UNIT #8971')).not.toBeInTheDocument()
  })

  it('nests child replies under their parent and opens an inline composer', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'authed-user', name: 'Initiate' } },
    } as any)

    mockUseLoaderData.mockReturnValue({
      topic: {
        id: 'topic-a',
        categoryId: 'cat-1',
        categorySlug: 'rules-announcements',
        categoryName: 'Rules & Directives',
        categoryColor: '#ff5540',
        userId: null,
        authorName: 'High Ascendant',
        authorAvatar: '/images/stage1_larva.png',
        authorStage: 4,
        title: 'Threaded discussion',
        slug: 'threaded-discussion',
        content: 'Original post body long enough.',
        isPinned: false,
        isLocked: false,
        views: 10,
        repliesCount: 2,
        upvotes: 1,
        lastReplyAt: '2026-08-03T20:30:00.000Z',
        createdAt: '2026-08-01T12:00:00.000Z',
      },
      posts: [
        {
          id: 'post-root',
          topicId: 'topic-a',
          parentId: null,
          userId: 'member-a',
          authorName: 'Architect Vaelen',
          authorAvatar: '/images/stage1_larva.png',
          authorStage: 3,
          content: 'Root reply body long enough to count.',
          upvotes: 3,
          createdAt: '2026-08-01T14:00:00.000Z',
        },
        {
          id: 'post-child',
          topicId: 'topic-a',
          parentId: 'post-root',
          userId: 'member-b',
          authorName: 'Larva Unit',
          authorAvatar: '/images/stage1_larva.png',
          authorStage: 1,
          content: 'Nested child reply body long enough.',
          upvotes: 1,
          createdAt: '2026-08-02T09:00:00.000Z',
        },
      ],
    })

    render(<ForumThreadPage />)

    const cards = screen.getAllByTestId('forum-post-card')
    expect(cards).toHaveLength(2)
    expect(cards[0]).toHaveAttribute('data-depth', '0')
    expect(cards[1]).toHaveAttribute('data-depth', '1')
    expect(screen.getByTestId('forum-reply-sort')).toBeInTheDocument()

    fireEvent.click(screen.getAllByTestId('forum-reply-to-comment')[0])
    expect(screen.getByTestId('forum-inline-reply-composer')).toBeInTheDocument()
    expect(await screen.findByLabelText('Reply to comment')).toBeInTheDocument()
  })


  it('quotes the topic into the top reply composer', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'authed-user', name: 'Initiate' } },
    } as any)

    mockUseLoaderData.mockReturnValue({
      topic: {
        id: 'topic-a',
        categoryId: 'cat-1',
        categorySlug: 'rules-announcements',
        categoryName: 'Rules & Directives',
        categoryColor: '#ff5540',
        userId: 'member-a',
        authorName: 'claw_lord',
        authorHandle: 'claw_lord',
        authorAvatar: '/images/stage1_larva.png',
        authorStage: 3,
        title: 'Quote the original transmission',
        slug: 'quote-the-original',
        content: 'Original post body long enough.',
        isPinned: false,
        isLocked: false,
        views: 10,
        repliesCount: 0,
        upvotes: 1,
        lastReplyAt: '2026-08-01T12:00:00.000Z',
        createdAt: '2026-08-01T12:00:00.000Z',
      },
      posts: [],
    })

    render(<ForumThreadPage />)

    fireEvent.click(screen.getByTestId('forum-quote-topic'))
    const composer = screen.getByTestId('forum-top-reply-composer')
    expect(await loadedTextarea(composer)).toHaveValue(
      '> @claw_lord held:\n> Original post body long enough.\n\n',
    )
  })

  it('quotes a reply into the inline composer with handle attribution', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'authed-user', name: 'Initiate' } },
    } as any)

    mockUseLoaderData.mockReturnValue({
      topic: {
        id: 'topic-a',
        categoryId: 'cat-1',
        categorySlug: 'rules-announcements',
        categoryName: 'Rules & Directives',
        categoryColor: '#ff5540',
        userId: null,
        authorName: 'High Ascendant',
        authorAvatar: '/images/stage1_larva.png',
        authorStage: 4,
        title: 'Threaded discussion',
        slug: 'threaded-discussion',
        content: 'Original post body long enough.',
        isPinned: false,
        isLocked: false,
        views: 10,
        repliesCount: 1,
        upvotes: 1,
        lastReplyAt: '2026-08-01T14:00:00.000Z',
        createdAt: '2026-08-01T12:00:00.000Z',
      },
      posts: [
        {
          id: 'post-root',
          topicId: 'topic-a',
          parentId: null,
          userId: 'member-a',
          authorName: 'pincer_prime',
          authorHandle: 'pincer_prime',
          authorAvatar: '/images/stage1_larva.png',
          authorStage: 3,
          content: 'Root reply body long enough to count.',
          upvotes: 3,
          createdAt: '2026-08-01T14:00:00.000Z',
        },
      ],
    })

    render(<ForumThreadPage />)

    fireEvent.click(screen.getByTestId('forum-quote-post'))
    const composer = screen.getByTestId('forum-inline-reply-composer')
    expect(await loadedTextarea(composer)).toHaveValue(
      '> @pincer_prime held:\n> Root reply body long enough to count.\n\n',
    )
  })

  it('inserts a quote into an already-open inline reply composer', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'authed-user', name: 'Initiate' } },
    } as any)

    mockUseLoaderData.mockReturnValue({
      topic: {
        id: 'topic-a',
        categoryId: 'cat-1',
        categorySlug: 'rules-announcements',
        categoryName: 'Rules & Directives',
        categoryColor: '#ff5540',
        userId: null,
        authorName: 'High Ascendant',
        authorAvatar: '/images/stage1_larva.png',
        authorStage: 4,
        title: 'Threaded discussion',
        slug: 'threaded-discussion',
        content: 'Original post body long enough.',
        isPinned: false,
        isLocked: false,
        views: 10,
        repliesCount: 1,
        upvotes: 1,
        lastReplyAt: '2026-08-01T14:00:00.000Z',
        createdAt: '2026-08-01T12:00:00.000Z',
      },
      posts: [
        {
          id: 'post-root',
          topicId: 'topic-a',
          parentId: null,
          userId: 'member-a',
          authorName: 'pincer_prime',
          authorHandle: 'pincer_prime',
          authorAvatar: '/images/stage1_larva.png',
          authorStage: 3,
          content: 'Root reply body long enough to count.',
          upvotes: 3,
          createdAt: '2026-08-01T14:00:00.000Z',
        },
      ],
    })

    render(<ForumThreadPage />)

    fireEvent.click(screen.getByTestId('forum-reply-to-comment'))
    const textarea = await loadedTextarea(screen.getByTestId('forum-inline-reply-composer'))
    expect(textarea).toHaveValue('')

    fireEvent.click(screen.getByTestId('forum-quote-post'))
    expect(textarea).toHaveValue('> @pincer_prime held:\n> Root reply body long enough to count.\n\n')
  })

  it('does not offer Quote on a withdrawn topic', () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'authed-user', name: 'Initiate' } },
    } as any)

    mockUseLoaderData.mockReturnValue({
      topic: {
        id: 'topic-a',
        categoryId: 'cat-1',
        categorySlug: 'rules-announcements',
        categoryName: 'Rules & Directives',
        categoryColor: '#ff5540',
        userId: 'member-a',
        authorName: 'claw_lord',
        authorHandle: 'claw_lord',
        authorAvatar: '/images/stage1_larva.png',
        authorStage: 3,
        title: 'Sealed transmission',
        slug: 'sealed-transmission',
        content: 'This body should stay sealed.',
        isPinned: false,
        isLocked: false,
        views: 10,
        repliesCount: 0,
        upvotes: 1,
        lastReplyAt: '2026-08-01T12:00:00.000Z',
        createdAt: '2026-08-01T12:00:00.000Z',
        deletedAt: '2026-09-06T02:00:00.000Z',
      },
      posts: [],
    })

    render(<ForumThreadPage />)

    expect(screen.queryByTestId('forum-quote-topic')).not.toBeInTheDocument()
    expect(screen.queryByTestId('forum-flag')).not.toBeInTheDocument()
    expect(screen.getByTestId('forum-withdrawn-body')).toBeInTheDocument()
  })

  it('shows topic revise and withdraw only to the author', () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'member-a', name: 'claw_lord' } },
    } as any)

    mockUseLoaderData.mockReturnValue({
      topic: {
        id: 'topic-a',
        categoryId: 'cat-1',
        categorySlug: 'rules-announcements',
        categoryName: 'Rules & Directives',
        categoryColor: '#ff5540',
        userId: 'member-a',
        authorName: 'claw_lord',
        authorHandle: 'claw_lord',
        authorAvatar: '/images/stage1_larva.png',
        authorStage: 1,
        title: 'Author owned thread',
        slug: 'author-owned-thread',
        content: 'Ask @pincer_prime before you molt tonight.',
        isPinned: false,
        isLocked: false,
        views: 3,
        repliesCount: 0,
        upvotes: 0,
        lastReplyAt: '2026-09-06T01:00:00.000Z',
        createdAt: '2026-09-06T01:00:00.000Z',
      },
      posts: [],
    })

    render(<ForumThreadPage />)

    expect(screen.getByTestId('forum-author-tools')).toBeInTheDocument()
    expect(screen.getByTestId('forum-mention-link')).toHaveTextContent('@pincer_prime')
    expect(screen.queryByTestId('forum-flag')).not.toBeInTheDocument()
  })

  it('hides topic author tools from a different signed-in member', () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'member-b', name: 'pincer_prime' } },
    } as any)

    mockUseLoaderData.mockReturnValue({
      topic: {
        id: 'topic-a',
        categoryId: 'cat-1',
        categorySlug: 'rules-announcements',
        categoryName: 'Rules & Directives',
        categoryColor: '#ff5540',
        userId: 'member-a',
        authorName: 'claw_lord',
        authorAvatar: '/images/stage1_larva.png',
        authorStage: 1,
        title: 'Author owned thread',
        slug: 'author-owned-thread',
        content: 'Thread body from member A long enough.',
        isPinned: false,
        isLocked: false,
        views: 3,
        repliesCount: 0,
        upvotes: 0,
        lastReplyAt: '2026-09-06T01:00:00.000Z',
        createdAt: '2026-09-06T01:00:00.000Z',
      },
      posts: [],
    })

    render(<ForumThreadPage />)
    expect(screen.queryByTestId('forum-author-tools')).not.toBeInTheDocument()
    expect(screen.getByTestId('forum-flag')).toBeInTheDocument()
  })

  it('shows a withdrawn tombstone for a sealed topic and reply', () => {
    mockUseLoaderData.mockReturnValue({
      topic: {
        id: 'topic-a',
        categoryId: 'cat-1',
        categorySlug: 'rules-announcements',
        categoryName: 'Rules & Directives',
        categoryColor: '#ff5540',
        userId: 'member-a',
        authorName: 'claw_lord',
        authorAvatar: '/images/stage1_larva.png',
        authorStage: 1,
        title: 'Author owned thread',
        slug: 'author-owned-thread',
        content: '',
        isPinned: false,
        isLocked: false,
        views: 3,
        repliesCount: 1,
        upvotes: 0,
        lastReplyAt: '2026-09-06T01:00:00.000Z',
        createdAt: '2026-09-06T01:00:00.000Z',
        deletedAt: '2026-09-06T02:00:00.000Z',
      },
      posts: [
        {
          id: 'post-b',
          topicId: 'topic-a',
          parentId: null,
          userId: 'member-b',
          authorName: 'pincer_prime',
          authorAvatar: '/images/stage1_larva.png',
          authorStage: 2,
          content: '',
          upvotes: 0,
          createdAt: '2026-09-06T01:30:00.000Z',
          deletedAt: '2026-09-06T02:05:00.000Z',
        },
      ],
    })

    render(<ForumThreadPage />)

    expect(screen.getByRole('heading', { level: 1, name: 'Author owned thread' })).toBeInTheDocument()
    expect(screen.getAllByTestId('forum-withdrawn-body').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByTestId('forum-withdrawn-badge')).toBeInTheDocument()
    expect(screen.queryByText(/Ask @pincer_prime/)).not.toBeInTheDocument()
    expect(screen.queryByTestId('forum-quote-topic')).not.toBeInTheDocument()
  })

  it('redirects a rules-directives thread URL to the stored board slug', async () => {
    const seed = INITIAL_FORUM_TOPICS[0]
    vi.mocked(getForumTopicDetailFn).mockResolvedValue({
      topic: {
        ...seed,
        categorySlug: 'rules-announcements',
        categoryName: 'Rules & Directives',
      },
      posts: [],
    } as any)
    const loader = Route.options.loader as any

    await expect(
      loader({
        params: {
          categorySlug: 'rules-directives',
          topicSlug: 'welcome-to-community-core-directives',
        },
      }),
    ).rejects.toThrow('REDIRECT')

    expect(mockRedirect).toHaveBeenCalledWith({
      to: '/forum/$categorySlug/$topicSlug',
      params: {
        categorySlug: 'rules-announcements',
        topicSlug: 'welcome-to-community-core-directives',
      },
      replace: true,
    })
  })
})
