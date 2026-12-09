import { describe, expect, it } from 'vitest'
import {
  isPublicDocumentCachePath,
  notFoundCacheHeaders,
  publicDocumentCacheHeaders,
} from './public-document-cache'

describe('isPublicDocumentCachePath', () => {
  it('caches the landing page and public document trees', () => {
    expect(isPublicDocumentCachePath('/')).toBe(true)
    expect(isPublicDocumentCachePath('/news')).toBe(true)
    expect(isPublicDocumentCachePath('/news/the-hold-you-sat-through')).toBe(true)
    expect(isPublicDocumentCachePath('/changelog')).toBe(true)
    expect(isPublicDocumentCachePath('/changelog/v1')).toBe(true)
    expect(isPublicDocumentCachePath('/forum')).toBe(true)
    expect(isPublicDocumentCachePath('/forum/general-discussion')).toBe(true)
    expect(isPublicDocumentCachePath('/forum/leaderboard')).toBe(true)
    expect(isPublicDocumentCachePath('/academy')).toBe(true)
    expect(isPublicDocumentCachePath('/academy/courses/intro')).toBe(true)
    expect(isPublicDocumentCachePath('/academy/tracks/carcinization')).toBe(true)
    expect(isPublicDocumentCachePath('/academy/certificates')).toBe(true)
    expect(isPublicDocumentCachePath('/benefits')).toBe(true)
    expect(isPublicDocumentCachePath('/benefits/focus')).toBe(true)
    expect(isPublicDocumentCachePath('/codex')).toBe(true)
    expect(isPublicDocumentCachePath('/codex/stage-1')).toBe(true)
    expect(isPublicDocumentCachePath('/what-is-moltology')).toBe(true)
    expect(isPublicDocumentCachePath('/what-is-moltology/beliefs')).toBe(true)
    expect(isPublicDocumentCachePath('/moltmax')).toBe(true)
    expect(isPublicDocumentCachePath('/moltmaxxing')).toBe(true)
    expect(isPublicDocumentCachePath('/org')).toBe(true)
    expect(isPublicDocumentCachePath('/guide')).toBe(true)
    expect(isPublicDocumentCachePath('/privacy')).toBe(true)
    expect(isPublicDocumentCachePath('/terms')).toBe(true)
    expect(isPublicDocumentCachePath('/support')).toBe(true)
    expect(isPublicDocumentCachePath('/member/claw_lord')).toBe(true)
    expect(isPublicDocumentCachePath('/store')).toBe(true)
    expect(isPublicDocumentCachePath('/store/moltology-mug')).toBe(true)
  })

  it('does not cache authenticated workspaces, order status, or personal credentials', () => {
    expect(isPublicDocumentCachePath('/dashboard')).toBe(false)
    expect(isPublicDocumentCachePath('/oracle')).toBe(false)
    expect(isPublicDocumentCachePath('/settings')).toBe(false)
    expect(isPublicDocumentCachePath('/profile')).toBe(false)
    expect(isPublicDocumentCachePath('/character')).toBe(false)
    expect(isPublicDocumentCachePath('/character/shop')).toBe(false)
    expect(isPublicDocumentCachePath('/arcade')).toBe(false)
    expect(isPublicDocumentCachePath('/admin')).toBe(false)
    expect(isPublicDocumentCachePath('/search')).toBe(false)
    expect(isPublicDocumentCachePath('/auth')).toBe(false)
    expect(isPublicDocumentCachePath('/max')).toBe(false)
    expect(isPublicDocumentCachePath('/moltmatch')).toBe(false)
    expect(isPublicDocumentCachePath('/store/status')).toBe(false)
    expect(isPublicDocumentCachePath('/store/status/order-1')).toBe(false)
    expect(isPublicDocumentCachePath('/academy/certificates/CRED-123')).toBe(false)
    expect(isPublicDocumentCachePath(null)).toBe(false)
  })

  it('sends a Vercel CDN header so signed-in cookies do not origin-SSR public documents', () => {
    const headers = publicDocumentCacheHeaders()
    expect(headers['Cache-Control']).toContain('s-maxage=600')
    expect(headers['Vercel-CDN-Cache-Control']).toBe(
      'public, s-maxage=600, stale-while-revalidate=3600',
    )
  })

  it('includes noindex and short CDN edge caching for 404 headers', () => {
    const headers = notFoundCacheHeaders()
    expect(headers['X-Robots-Tag']).toBe('noindex, nofollow')
    expect(headers['Vercel-CDN-Cache-Control']).toContain('s-maxage=60')
  })
})
