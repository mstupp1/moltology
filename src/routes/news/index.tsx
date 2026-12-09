import React, { Suspense, lazy } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { getBlogPostsFn } from '@/lib/server/api'
import type { BlogPostData } from '@/lib/blog-data'
import { seo } from '@/lib/seo'
import { getAbsoluteAssetUrl, getAssetUrl } from '@/lib/assets'
import { HUDPageLoader } from '@/components/ui/HUDPageLoader'

const LazyNewsIndexPage = lazy(() =>
  import('@/components/news/NewsIndexPage').then((m) => ({ default: m.NewsIndexPage }))
)

function NewsIndexRoute() {
  return (
    <Suspense fallback={<HUDPageLoader />}>
      <LazyNewsIndexPage />
    </Suspense>
  )
}

export const Route = createFileRoute('/news/')({
  loader: async () => {
    try {
      const fetched = await getBlogPostsFn()
      if (fetched && fetched.length > 0) return fetched as BlogPostData[]
    } catch (e) {
      console.warn('Loader error fetching news posts:', e)
    }
    const { INITIAL_BLOG_POSTS } = await import('@/lib/blog-data')
    return INITIAL_BLOG_POSTS
  },
  head: () => ({
    meta: [
      ...seo({
        title: 'MoltNation News | Stories from Moltology',
        description: 'MoltNation News covers AI agents, robots, and the people working next to them, reported from the bottom of the ocean.',
        keywords: 'MoltNation News, AI, focus, deep work, Moltology, carcinization',
        ogImage: getAbsoluteAssetUrl('images/ai_learning_ascension_cover.jpg'),
        canonical: 'https://moltology.org/news',
        siteName: 'MoltNation News',
        twitterCard: 'summary_large_image',
        twitterSite: '@moltology',
      }),
    ],
    links: [
      { rel: 'canonical', href: 'https://moltology.org/news' },
    ],
  }),
  component: NewsIndexRoute,
})

function DispatchLink({
  slug,
  className,
  children,
}: {
  slug: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <a href={`/news/${slug}`} className={className}>
      {children}
    </a>
  )
}
