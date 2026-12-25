import React from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Newspaper } from 'lucide-react'
import { getAssetUrl } from '@/lib/assets'
import { formatNewsTitle, type BlogPostData } from '@/lib/blog-data'
import { getBlogPostsFn } from '@/lib/server/api'
import { PendingBar, REVEAL_CLASS } from '@/components/ui/PendingBar'
import { cn } from '@/lib/utils'
import { useAppQuery } from '@/lib/query/account'
import { FRESH, contentKeys } from '@/lib/query/content'
import { DASHBOARD_FOCUS, DashboardEmptyRow, DashboardPanel } from './DashboardPanel'

export const DASHBOARD_NEWS_LIMIT = 4

export function DashboardNewsPanel() {
  const navigate = useNavigate()
  const { data, isError } = useAppQuery<BlogPostData[]>({
    queryKey: contentKeys.news,
    queryFn: async () => ((await getBlogPostsFn()) ?? []) as BlogPostData[],
    staleTime: FRESH.content,
  })
  const posts = (data ?? (isError ? [] : undefined))?.slice(0, DASHBOARD_NEWS_LIMIT)

  return (
    <DashboardPanel
      icon={<Newspaper />}
      title="MoltNation News"
      action={{ label: 'All news', onClick: () => navigate({ to: '/news' }) }}
      data-testid="dashboard-news"
    >
      {!posts ? (
        <ul className="divide-y divide-line-subtle -my-1">
          {Array.from({ length: DASHBOARD_NEWS_LIMIT }, (_, i) => (
            <li key={i} className="flex items-center gap-3 py-2 sm:py-2.5">
              <PendingBar width={72} className="h-12 shrink-0 rounded-control" label="Loading a story" />
              <span className="min-w-0 flex-1 flex flex-col gap-0.5" aria-hidden="true">
                <span className="text-2xs"><PendingBar width="40%" /></span>
                <span className="text-sm leading-snug"><PendingBar width="90%" /></span>
              </span>
            </li>
          ))}
        </ul>
      ) : posts.length === 0 ? (
        <DashboardEmptyRow title="No dispatches yet" body="The news desk is listening." />
      ) : (
        <ul className={cn('divide-y divide-line-subtle -my-1', REVEAL_CLASS)}>
          {posts.map((post) => (
            <li key={post.slug}>
              <Link
                to="/news/$slug"
                params={{ slug: post.slug }}
                className={cn('group flex items-center gap-3 py-2 sm:py-2.5 rounded-control hover:bg-surface-2 -mx-2 px-2 transition-colors', DASHBOARD_FOCUS)}
              >
                <span
                  className="relative w-[72px] h-12 shrink-0 rounded-control overflow-hidden border border-line-subtle bg-surface-3 flex items-center justify-center"
                  aria-hidden="true"
                >
                  <Newspaper className="w-4 h-4 text-ink-muted" />
                  {post.coverImageUrl ? (
                    <img
                      src={getAssetUrl(post.coverImageUrl)}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      width={72}
                      height={48}
                      onError={(e) => {
                        e.currentTarget.style.visibility = 'hidden'
                      }}
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <span className="block text-2xs text-ink-muted truncate">
                    <span className="text-cyan-glow font-semibold">{post.category}</span>
                    <span aria-hidden="true"> · </span>
                    {post.readTimeMinutes} min read
                  </span>
                  <span className="text-sm font-semibold text-ink group-hover:text-cyan-glow transition-colors leading-snug line-clamp-2">
                    {formatNewsTitle(post.title).headline}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </DashboardPanel>
  )
}
