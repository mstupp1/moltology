import React, { useState, useEffect, useRef } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { Plus, MessageSquare, ShieldCheck, Search, LayoutGrid, SearchX, Trophy } from 'lucide-react'
import { ForumShell } from '@/components/forum/ForumShell'
import { CommunityPhoto } from '@/components/forum/CommunityPhoto'
import { LeaderboardRailCard } from '@/components/leaderboard/LeaderboardRailCard'
import { HudTitlePanel } from '@/components/hud/HudTitlePanel'
import { HudButton } from '@/components/ui/HudButton'
import { ForumTopicRow } from '@/components/forum/ForumTopicRow'
import { ForumBoardNav, ForumSortTabs, type ForumSortKey } from '@/components/forum/ForumBoardNav'
import { InlineTopicComposer, InlineTopicComposerHandle } from '@/components/forum/InlineTopicComposer'
import { ForumRulesDialog } from '@/components/forum/ForumRulesDialog'
import { getForumCategoriesFn, getForumTopicsFn, ForumCategoryEntry, ForumTopicEntry } from '@/lib/server/api'
import { useAuthSession } from '@/hooks/useAuthSession'
import { getAuthJWTToken } from '@/lib/jwt'
import { syncForumVotesFromServer } from '@/lib/forum-vote-cache'
import { HudWorkspaceGhost } from '@/components/hud/HudGhostSkeletons'
import { seo } from '@/lib/seo'
import { MAX_PAGE_SIZE, PAGE_SIZES, mergeById, takePage } from '@/lib/pagination'
import { AutoLoadMore } from '@/components/ui/AutoLoadMore'
import { useAppQuery, useAppQueryClient } from '@/lib/query/account'
import { FRESH, forumKeys } from '@/lib/query/content'
import { useForgetForumReads } from '@/hooks/useForgetForumReads'

const TOPIC_PAGE = PAGE_SIZES.forumTopics

/**
 * The rows shown for one view. After scrolling, the saved copy holds every page
 * loaded so far, so Back lands on the same spot in the list. `offset` counts rows
 * the server sent (topics posted here are not counted).
 */
type TopicPage = { items: ForumTopicEntry[]; hasMore: boolean; offset?: number }

/** The forum list a member is looking at, as a cache key. */
function topicListView(sortBy: string, query: string, board: string | undefined, userId: string | null | undefined) {
  return { sortBy, query, board: board ?? null, userId: userId ?? null }
}

export const Route = createFileRoute('/_hud/forum/')({
  loader: async () => {
    let categories: ForumCategoryEntry[] = []
    let topics: ForumTopicEntry[] = []
    let hasMore = false
    try {
      const [cats, tops] = await Promise.all([
        getForumCategoriesFn(),
        // One extra row tells us whether scrolling has another page to load.
        getForumTopicsFn({ data: { sortBy: 'hot', limit: TOPIC_PAGE + 1 } }),
      ])
      if (cats && cats.length > 0) categories = cats
      if (tops && tops.length > 0) {
        const page = takePage(tops, TOPIC_PAGE)
        topics = page.items
        hasMore = page.hasMore
      }
    } catch (e) {
      console.warn('Forum index loader error:', e)
    }
    return { categories, topics, hasMore }
  },
  head: () => ({
    meta: [
      ...seo({
        title: 'Forum | Moltology',
        description: 'Join the Moltology community forums: discuss carcinization, AI, molting habits, and personal growth with fellow members.',
        canonical: 'https://moltology.org/forum',
        siteName: 'Moltology Forums',
        twitterSite: '@moltology',
      }),
    ],
    links: [{ rel: 'canonical', href: 'https://moltology.org/forum' }],
  }),
  component: ForumIndexPage,
  pendingComponent: HudWorkspaceGhost,
  staleTime: FRESH.forum,
  preloadStaleTime: FRESH.forum,
})

const FIELD =
  'w-full min-h-8 bg-surface-2 border border-line hover:border-line-hover focus:border-cyan-glow focus:shadow-field-focus text-xs text-ink outline-hidden rounded-control transition-colors'

function ForumIndexPage() {
  const { categories, topics, hasMore: loaderHasMore } = Route.useLoaderData()
  const navigate = useNavigate()
  const session = useAuthSession()
  const userId = session.userId
  const composerRef = useRef<InlineTopicComposerHandle>(null)
  const [showRules, setShowRules] = useState(false)
  const queryClient = useAppQueryClient()
  const forgetForumReads = useForgetForumReads()
  // A revisit paints the saved list (every page scrolled through) and boards, not the loader's first page.
  const savedFirstPage = queryClient.getQueryData<TopicPage>(forumKeys.topics(topicListView('hot', '', undefined, userId)))
  const savedBoards = userId ? queryClient.getQueryData<ForumCategoryEntry[]>(forumKeys.categories(userId)) : undefined
  const [topicsState, setTopicsState] = useState<ForumTopicEntry[]>(savedFirstPage?.items ?? topics)
  const [categoriesState, setCategoriesState] = useState<ForumCategoryEntry[]>(
    savedBoards && savedBoards.length > 0 ? savedBoards : categories,
  )
  const [sortBy, setSortBy] = useState<ForumSortKey>('hot')
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [boardFilter, setBoardFilter] = useState<string>('ALL')
  const [hasMore, setHasMore] = useState(savedFirstPage?.hasMore ?? loaderHasMore)
  const [loadingMore, setLoadingMore] = useState(false)
  // Rows the server has handed us for the current view; topics created here are not counted.
  const [serverOffset, setServerOffset] = useState(savedFirstPage?.offset ?? savedFirstPage?.items.length ?? topics.length)

  // Unread counts need the member's JWT, which SSR loaders cannot send.
  const memberBoards = useAppQuery<ForumCategoryEntry[]>({
    queryKey: forumKeys.categories(userId),
    queryFn: async () => {
      const token = await getAuthJWTToken()
      return (await getForumCategoriesFn({ data: { userId: userId!, token: token ?? undefined } })) ?? []
    },
    enabled: Boolean(userId),
    staleTime: FRESH.forum,
  })
  useEffect(() => {
    const boards = memberBoards.data
    setCategoriesState(boards && boards.length > 0 ? boards : categories)
  }, [categories, memberBoards.data])

  // Lists carry previews, not whole bodies, so a search asks the server once typing pauses.
  useEffect(() => {
    const trimmed = searchQuery.trim()
    if (!trimmed) {
      setDebouncedQuery('')
      return
    }
    const timer = setTimeout(() => setDebouncedQuery(trimmed), 300)
    return () => clearTimeout(timer)
  }, [searchQuery])

  const boardSlug = boardFilter === 'ALL' ? undefined : boardFilter

  const fetchTopicPage = async (offset: number, limit: number = TOPIC_PAGE) => {
    const token = userId ? await getAuthJWTToken() : null
    const auth = userId ? { userId, token: token ?? undefined } : {}
    const found = await getForumTopicsFn({
      data: {
        sortBy,
        limit: limit + 1,
        ...(offset > 0 ? { offset } : {}),
        ...(debouncedQuery ? { query: debouncedQuery } : {}),
        ...(boardSlug ? { categorySlug: boardSlug } : {}),
        ...auth,
      },
    })
    return takePage(found ?? [], limit)
  }

  // Guests on the default view already have the loader's list; everything else asks the server
  // once and keeps the first page for revisits.
  const usesServerList = Boolean(userId) || sortBy !== 'hot' || Boolean(debouncedQuery) || Boolean(boardSlug)
  const listKey = forumKeys.topics(topicListView(sortBy, debouncedQuery, boardSlug, userId))
  const firstPage = useAppQuery<TopicPage>({
    queryKey: listKey,
    queryFn: async () => {
      // A refresh reloads as many rows as were scrolled through, so the list does not shrink under the reader.
      const shown = queryClient.getQueryData<TopicPage>(listKey)?.items.length ?? 0
      const page = await fetchTopicPage(0, Math.min(Math.max(TOPIC_PAGE, shown), MAX_PAGE_SIZE))
      if (userId) syncForumVotesFromServer(userId, page.items)
      return page
    },
    enabled: usesServerList && !session.isPending,
    staleTime: FRESH.forum,
  })
  const loading = usesServerList && firstPage.isFetching && !firstPage.data

  useEffect(() => {
    if (!usesServerList) {
      // Guests on the default view keep what they scrolled through until the loader list changes.
      const saved = queryClient.getQueryData<TopicPage>(listKey)
      const keep = saved && saved.items.length > topics.length && topics.every((t) => saved.items.some((s) => s.id === t.id))
      setTopicsState(keep ? saved.items : topics)
      setHasMore(keep ? saved.hasMore : loaderHasMore)
      setServerOffset(keep ? (saved.offset ?? saved.items.length) : topics.length)
      return
    }
    if (firstPage.isError && !firstPage.data) {
      if (debouncedQuery) {
        setTopicsState([])
        setHasMore(false)
      }
      return
    }
    const page = firstPage.data
    if (!page) return
    // An empty signed-in default view keeps the loader list rather than blanking the page.
    if (page.items.length > 0 || debouncedQuery || sortBy !== 'hot' || boardSlug) {
      setTopicsState(page.items)
      setHasMore(page.hasMore)
      setServerOffset(page.offset ?? page.items.length)
    }
    // The page result already reflects sortBy, debouncedQuery and boardSlug.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usesServerList, firstPage.data, firstPage.isError, topics, loaderHasMore])

  const loadMoreTopics = async () => {
    if (loadingMore) return
    setLoadingMore(true)
    try {
      const page = await fetchTopicPage(serverOffset)
      if (userId) syncForumVotesFromServer(userId, page.items)
      const merged = mergeById(topicsState, page.items)
      const offset = serverOffset + page.items.length
      setTopicsState(merged)
      setHasMore(page.hasMore)
      setServerOffset(offset)
      queryClient.setQueryData<TopicPage>(listKey, { items: merged, hasMore: page.hasMore, offset })
    } finally {
      // A failure reaches AutoLoadMore, which offers "Try again".
      setLoadingMore(false)
    }
  }

  const trimmedQuery = searchQuery.trim()
  const query = trimmedQuery.toLowerCase()
  // Narrow what is on screen right away while the server search is still in flight.
  const waitingOnSearch = trimmedQuery !== debouncedQuery
  const visibleTopics = topicsState.filter((topic) => {
    const matchesBoard = boardFilter === 'ALL' || topic.categorySlug === boardFilter || topic.categoryId === boardFilter
    const matchesSearch =
      !waitingOnSearch ||
      !query ||
      topic.title.toLowerCase().includes(query) ||
      topic.content.toLowerCase().includes(query)
    return matchesBoard && matchesSearch
  })

  const filtering = !!trimmedQuery || boardFilter !== 'ALL'
  const clearFilters = () => {
    setSearchQuery('')
    setBoardFilter('ALL')
  }

  const startPost = () => composerRef.current?.expandAndFocus()

  return (
    <ForumShell>
      <div className="space-y-2 sm:space-y-4 lg:space-y-5 font-sans relative pb-8">
        <HudTitlePanel
          treatment="band"
          title="Forum"
          actions={
            <>
              <HudButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowRules(true)}
                icon={<ShieldCheck className="w-3.5 h-3.5" />}
              >
                <span>Rules</span>
              </HudButton>
              <HudButton type="button" variant="primary" size="sm" onClick={startPost} icon={<Plus className="w-4 h-4" />}>
                <span>New post</span>
              </HudButton>
            </>
          }
        />

        <CommunityPhoto />

        <ForumBoardNav boards={categoriesState} variant="strip" className="lg:hidden" />

        <Link
          to="/forum/leaderboard"
          className="lg:hidden flex items-center gap-2 min-h-11 px-3 rounded-card border border-line-subtle bg-surface-1 hud-sheen text-xs font-semibold text-ink hover:bg-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
          data-testid="forum-leaderboard-link"
        >
          <Trophy className="w-4 h-4 text-cyan-glow" aria-hidden="true" />
          <span className="flex-1">Leaderboard</span>
          <span className="text-2xs font-normal text-ink-muted">Top members this week</span>
        </Link>

        {/* From 2xl the boards move to their own left column (three columns, like Reddit or
            Discourse); below that they sit in the right rail under the leaderboard. */}
        <div className="grid grid-cols-1 lg:grid-cols-12 2xl:grid-cols-[300px_minmax(0,1fr)_360px] gap-2 sm:gap-4 lg:gap-5 items-start">
          <aside className="hidden min-w-0 2xl:block 2xl:sticky 2xl:top-4">
            <ForumBoardNav boards={categoriesState} variant="list" />
          </aside>

          <div className="lg:col-span-8 2xl:col-span-1 space-y-2 sm:space-y-4 min-w-0">
            <InlineTopicComposer
              ref={composerRef}
              showPrompt={false}
              categories={categoriesState}
              onCreated={(topic) => {
                setTopicsState((prev) => [topic, ...prev])
                forgetForumReads()
                navigate({
                  to: '/forum/$categorySlug/$topicSlug',
                  params: {
                    categorySlug: topic.categorySlug || 'general-discussion',
                    topicSlug: topic.slug,
                  },
                })
              }}
            />

            <section aria-labelledby="forum-posts-heading" className="min-w-0 space-y-2 sm:space-y-3">
              <header className="space-y-3 rounded-card border border-line-subtle bg-surface-1 hud-sheen p-3 sm:p-4 lg:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="forum-posts-heading" className="font-grotesk text-sm font-semibold text-ink flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-cyan-glow" aria-hidden="true" />
                    Posts
                  </h2>
                  <ForumSortTabs value={sortBy} onChange={setSortBy} />
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search posts"
                      aria-label="Search posts"
                      className={`${FIELD} pl-8 pr-2.5 py-1.5 placeholder:text-ink-muted`}
                    />
                  </div>
                  <label className="relative sm:w-56 shrink-0">
                    <span className="sr-only">Filter by board</span>
                    <LayoutGrid className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <select
                      value={boardFilter}
                      onChange={(e) => setBoardFilter(e.target.value)}
                      className={`${FIELD} pl-8 pr-2.5 py-1.5`}
                    >
                      <option value="ALL" className="bg-surface-2 text-ink">
                        All boards
                      </option>
                      {categoriesState.map((cat) => (
                        <option key={cat.id} value={cat.slug} className="bg-surface-2 text-ink">
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </header>

              {loading && visibleTopics.length === 0 ? (
                <div className="space-y-2" aria-busy="true">
                  <div className="h-24 bg-surface-1 border border-line-subtle rounded-card animate-pulse" />
                  <div className="h-24 bg-surface-1 border border-line-subtle rounded-card animate-pulse" />
                </div>
              ) : visibleTopics.length === 0 ? (
                <div className="p-8 text-center rounded-card border border-line-subtle bg-surface-1 space-y-3" data-testid="forum-empty">
                  {filtering ? (
                    <>
                      <SearchX className="w-6 h-6 text-ink-muted mx-auto" aria-hidden="true" />
                      <p className="text-sm font-semibold text-ink">No posts match</p>
                      <p className="text-xs text-ink-muted">Try other words or look across every board.</p>
                      <HudButton type="button" variant="secondary" size="sm" onClick={clearFilters}>
                        Clear filters
                      </HudButton>
                    </>
                  ) : (
                    <>
                      <MessageSquare className="w-6 h-6 text-ink-muted mx-auto" aria-hidden="true" />
                      <p className="text-sm font-semibold text-ink">No posts yet</p>
                      <p className="text-xs text-ink-muted">Start the first conversation.</p>
                    </>
                  )}
                </div>
              ) : (
                <div className={`space-y-1.5 sm:space-y-2 transition-opacity ${loading ? 'opacity-60' : ''}`}>
                  {visibleTopics.map((topic) => (
                    <ForumTopicRow key={topic.id} topic={topic} />
                  ))}
                  {hasMore && !waitingOnSearch && !loading && (
                    <AutoLoadMore
                      label="Load more posts"
                      loading={loadingMore}
                      testId="forum-topics-load-more"
                      onLoad={loadMoreTopics}
                    />
                  )}
                </div>
              )}
            </section>
          </div>

          <aside className="hidden min-w-0 lg:block lg:col-span-4 2xl:col-span-1 lg:sticky lg:top-4 space-y-2 sm:space-y-4">
            <LeaderboardRailCard />
            <ForumBoardNav boards={categoriesState} variant="list" className="2xl:hidden" />
          </aside>
        </div>
      </div>

      {showRules && <ForumRulesDialog onClose={() => setShowRules(false)} />}
    </ForumShell>
  )
}
