import { describe, it, expect, vi, beforeEach } from 'vitest'
import { generateRssFeedXml, generateSitemapXml } from '@/lib/seo'
import { INITIAL_BLOG_POSTS } from '@/lib/blog-data'
import { benefitSitemapEntries } from '@/lib/benefits/summaries'

vi.mock('@/lib/server/api', () => ({
  getBlogPostsFn: vi.fn(),
}))

vi.mock('@/lib/server/db-services', () => ({
  loadForumSitemapData: vi.fn(),
}))

vi.mock('@/lib/server/academy', () => ({
  getAcademySitemapData: vi.fn(),
}))

import { getBlogPostsFn } from '@/lib/server/api'
import { loadForumSitemapData } from '@/lib/server/db-services'
import { getAcademySitemapData } from '@/lib/server/academy'
import {
  loadAcademySitemapEntries,
  loadForumSitemapEntries,
  loadPublishedBlogPosts,
  rssXmlResponse,
  sitemapXmlResponse,
} from './document-feeds'

describe('published document feeds', () => {
  beforeEach(() => {
    vi.mocked(getBlogPostsFn).mockReset()
    vi.mocked(loadForumSitemapData).mockReset().mockResolvedValue({ categories: [], topics: [] })
    vi.mocked(getAcademySitemapData).mockReset().mockResolvedValue({ trackSlugs: [], courses: [] })
  })

  it('uses live published posts when the listing source returns them', async () => {
    const livePosts = [
      {
        ...INITIAL_BLOG_POSTS[0],
        slug: 'world-foundation-models-pixel-ecdysis-latent-jepa',
        title: 'World Foundation Models',
      },
    ]
    vi.mocked(getBlogPostsFn).mockResolvedValue(livePosts as never)

    const posts = await loadPublishedBlogPosts()
    expect(posts.map((post) => post.slug)).toEqual([
      'world-foundation-models-pixel-ecdysis-latent-jepa',
    ])
  })

  it('falls back to seed posts when the listing source is empty or fails', async () => {
    vi.mocked(getBlogPostsFn).mockResolvedValue([] as never)
    await expect(loadPublishedBlogPosts()).resolves.toEqual(INITIAL_BLOG_POSTS)

    vi.mocked(getBlogPostsFn).mockRejectedValue(new Error('trench silent'))
    await expect(loadPublishedBlogPosts()).resolves.toEqual(INITIAL_BLOG_POSTS)
  })

  it('builds rss.xml and sitemap.xml from the same published post list as /news', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-31T23:00:00.000Z'))
    try {
      const livePosts = [
        {
          ...INITIAL_BLOG_POSTS[0],
          slug: 'world-foundation-models-pixel-ecdysis-latent-jepa',
          title: 'World Foundation Models',
          summary: 'Latent JEPA ecdysis on the wire.',
          publishedAt: '2026-08-24T00:00:00.000Z',
        },
      ]
      vi.mocked(getBlogPostsFn).mockResolvedValue(livePosts as never)

      const rss = await rssXmlResponse()
      const sitemap = await sitemapXmlResponse()
      const rssXml = await rss.text()
      const sitemapXml = await sitemap.text()

      expect(rss.headers.get('Content-Type')).toContain('application/rss+xml')
      expect(sitemap.headers.get('Content-Type')).toContain('application/xml')
      expect(rssXml).toBe(generateRssFeedXml(livePosts, 'https://moltology.org'))
      expect(sitemapXml).toBe(generateSitemapXml(livePosts, 'https://moltology.org', benefitSitemapEntries('https://moltology.org')))
      expect(sitemapXml).toContain(
        '<loc>https://moltology.org/news/world-foundation-models-pixel-ecdysis-latent-jepa</loc>',
      )
      expect(sitemapXml).toContain('<loc>https://moltology.org/benefits</loc>')
      expect(sitemapXml).toContain('<loc>https://moltology.org/benefits/libido</loc>')
      expect(rssXml).toContain(
        '<link>https://moltology.org/news/world-foundation-models-pixel-ecdysis-latent-jepa</link>',
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('lists forum boards and topics, skipping empty slugs and surviving lookup failure', async () => {
    vi.mocked(loadForumSitemapData).mockResolvedValueOnce({
      categories: [{ slug: 'general' }, { slug: '' }],
      topics: [
        {
          slug: 'first-molt',
          categorySlug: 'general',
          lastReplyAt: '2026-11-10T12:00:00.000Z',
          updatedAt: null,
          createdAt: '2026-11-01T00:00:00.000Z',
        },
        {
          slug: 'orphan',
          categorySlug: null,
          lastReplyAt: null,
          updatedAt: null,
          createdAt: '2026-11-01T00:00:00.000Z',
        },
      ],
    })

    const entries = await loadForumSitemapEntries('https://moltology.org')

    expect(entries.map((e) => e.loc)).toEqual([
      'https://moltology.org/forum/general',
      'https://moltology.org/forum/general/first-molt',
    ])
    expect(entries[1].lastmod).toBe('2026-11-10')
    expect(loadForumSitemapData).toHaveBeenCalledTimes(1)

    vi.mocked(loadForumSitemapData).mockRejectedValueOnce(new Error('down'))
    await expect(loadForumSitemapEntries('https://moltology.org')).resolves.toEqual([])
  })

  it('lists published Academy tracks, courses and preview lessons, and survives lookup failure', async () => {
    vi.mocked(getAcademySitemapData).mockResolvedValueOnce({
      trackSlugs: ['first-molt'],
      courses: [
        { slug: 'introduction-to-ecdysis', previewLessonSlugs: ['first-shed-check'] },
        { slug: 'deep-water', previewLessonSlugs: [] },
      ],
    })

    const entries = await loadAcademySitemapEntries('https://moltology.org')
    expect(entries.map((entry) => entry.loc)).toEqual([
      'https://moltology.org/academy/tracks/first-molt',
      'https://moltology.org/academy/courses/introduction-to-ecdysis',
      'https://moltology.org/academy/courses/introduction-to-ecdysis/lessons/first-shed-check',
      'https://moltology.org/academy/courses/deep-water',
    ])
    expect(entries.some((entry) => entry.loc.includes('/certificates/'))).toBe(false)

    vi.mocked(getAcademySitemapData).mockRejectedValueOnce(new Error('catalog down'))
    await expect(loadAcademySitemapEntries('https://moltology.org')).resolves.toEqual([])
  })
})
