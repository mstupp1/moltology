import { generateRssFeedXml, generateSitemapXml, SITE_ORIGIN, type SitemapUrlEntry } from '@/lib/seo'
import { getBlogPostsFn } from '@/lib/server/api'
import { loadForumSitemapData } from '@/lib/server/db-services'
import { INITIAL_BLOG_POSTS, type BlogPostData } from '@/lib/blog-data'
import { getAcademySitemapData } from '@/lib/server/academy'
import { benefitSitemapEntries } from '@/lib/benefits/summaries'

export async function loadPublishedBlogPosts(): Promise<BlogPostData[]> {
  try {
    const fetched = await getBlogPostsFn()
    if (fetched && fetched.length > 0) {
      return fetched as BlogPostData[]
    }
  } catch (error) {
    console.warn('Error loading published posts for document routes:', error)
  }
  return INITIAL_BLOG_POSTS
}

function cdnCacheValue(cacheControl: string): string {
  const match = cacheControl.match(/s-maxage=(\d+)/)
  const sMaxAge = match ? match[1] : '3600'
  return `public, s-maxage=${sMaxAge}, stale-while-revalidate=86400`
}

export function xmlDocumentResponse(
  body: string,
  contentType: string,
  cacheControl: string,
): Response {
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
      'Vercel-CDN-Cache-Control': cdnCacheValue(cacheControl),
    },
  })
}

export function markdownDocumentResponse(
  body: string,
  cacheControl: string,
  status = 200,
): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': cacheControl,
      'Vercel-CDN-Cache-Control': cdnCacheValue(cacheControl),
    },
  })
}

export async function rssXmlResponse(): Promise<Response> {
  const posts = await loadPublishedBlogPosts()
  return xmlDocumentResponse(
    generateRssFeedXml(posts, SITE_ORIGIN),
    'application/rss+xml; charset=utf-8',
    'public, max-age=1800, s-maxage=3600',
  )
}

/** Most recent topics listed in the sitemap; older ones are still reachable from their board. */
export const SITEMAP_FORUM_TOPIC_MAX = 500

function sitemapDay(value: string | null | undefined): string | undefined {
  if (!value) return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString().split('T')[0]
}

/**
 * Public forum boards and topics for the sitemap. The forum lists load by scrolling,
 * which search engines do not do, so this is how they find older topics.
 */
export async function loadForumSitemapEntries(baseUrl = SITE_ORIGIN): Promise<SitemapUrlEntry[]> {
  const entries: SitemapUrlEntry[] = []
  try {
    const { categories, topics } = await loadForumSitemapData(SITEMAP_FORUM_TOPIC_MAX)
    for (const board of categories) {
      if (!board.slug) continue
      entries.push({ loc: `${baseUrl}/forum/${encodeURIComponent(board.slug)}`, changefreq: 'daily', priority: 0.6 })
    }
    for (const topic of topics) {
      if (!topic.slug || !topic.categorySlug) continue
      entries.push({
        loc: `${baseUrl}/forum/${encodeURIComponent(topic.categorySlug)}/${encodeURIComponent(topic.slug)}`,
        lastmod: sitemapDay(topic.lastReplyAt || topic.updatedAt || topic.createdAt),
        changefreq: 'weekly',
        priority: 0.5,
      })
    }
  } catch (error) {
    console.warn('Error loading forum pages for the sitemap:', error)
  }
  return entries
}

/**
 * Published Academy tracks, courses and preview lessons for the sitemap. Other lessons open only
 * after signing up and enrolling, so they would index as a sign-up prompt
 * (docs/logic/decisions/2026-11-18-public-profiles-and-lessons.md). Credential pages name a learner and stay out.
 */
export async function loadAcademySitemapEntries(baseUrl = SITE_ORIGIN): Promise<SitemapUrlEntry[]> {
  const entries: SitemapUrlEntry[] = []
  try {
    const data = await getAcademySitemapData()
    for (const trackSlug of data.trackSlugs) {
      if (!trackSlug) continue
      entries.push({ loc: `${baseUrl}/academy/tracks/${encodeURIComponent(trackSlug)}`, changefreq: 'weekly', priority: 0.6 })
    }
    for (const course of data.courses) {
      if (!course.slug) continue
      const coursePath = `${baseUrl}/academy/courses/${encodeURIComponent(course.slug)}`
      entries.push({ loc: coursePath, changefreq: 'weekly', priority: 0.6 })
      for (const lessonSlug of course.previewLessonSlugs) {
        if (!lessonSlug) continue
        entries.push({ loc: `${coursePath}/lessons/${encodeURIComponent(lessonSlug)}`, changefreq: 'monthly', priority: 0.5 })
      }
    }
  } catch (error) {
    console.warn('Error loading Academy pages for the sitemap:', error)
  }
  return entries
}

export async function sitemapXmlResponse(): Promise<Response> {
  const [posts, forum, academy] = await Promise.all([
    loadPublishedBlogPosts(),
    loadForumSitemapEntries(),
    loadAcademySitemapEntries(),
  ])
  return xmlDocumentResponse(
    generateSitemapXml(posts, SITE_ORIGIN, [...benefitSitemapEntries(), ...forum, ...academy]),
    'application/xml; charset=utf-8',
    'public, max-age=3600, s-maxage=86400',
  )
}
