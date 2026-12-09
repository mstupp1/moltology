import { xRobotsNoindexHeaders } from './seo'

/**
 * Guest-identical public documents whose SSR loaders hit Postgres or run SSR rendering.
 * CDN-cache these in production so crawlers do not keep Neon compute or Vercel functions busy.
 * Session chrome stays client-side (same pattern as the landing page).
 */
export const PUBLIC_DOCUMENT_CACHE_CONTROL =
  'public, max-age=0, must-revalidate, s-maxage=600, stale-while-revalidate=3600'

/**
 * Force the Vercel CDN to cache guest-identical HTML even when a signed-in
 * session cookie is on the request. Browser cache stays max-age=0.
 */
export const PUBLIC_DOCUMENT_CDN_CACHE_CONTROL =
  'public, s-maxage=600, stale-while-revalidate=3600'

export function publicDocumentCacheHeaders(): Record<string, string> {
  return {
    'Cache-Control': PUBLIC_DOCUMENT_CACHE_CONTROL,
    'Vercel-CDN-Cache-Control': PUBLIC_DOCUMENT_CDN_CACHE_CONTROL,
  }
}

export function notFoundCacheHeaders(): Record<string, string> {
  return {
    ...xRobotsNoindexHeaders(),
    'Cache-Control': 'public, max-age=0, must-revalidate, s-maxage=60, stale-while-revalidate=300',
    'Vercel-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
  }
}

const PUBLIC_DOCUMENT_PREFIXES = [
  '/news',
  '/changelog',
  '/forum',
  '/academy',
  '/benefits',
  '/codex',
  '/what-is-moltology',
  '/moltmax',
  '/moltmaxxing',
  '/org',
  '/guide',
  '/privacy',
  '/terms',
  '/support',
  '/member',
  '/store',
] as const

export function isPublicDocumentCachePath(pathname?: string | null): boolean {
  if (!pathname) return false
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (clean === '/') return true
  if (clean === '/store/status' || clean.startsWith('/store/status/')) return false
  if (clean === '/academy/certificates') return true
  if (clean.startsWith('/academy/certificates/')) return false
  return PUBLIC_DOCUMENT_PREFIXES.some(
    (prefix) => clean === prefix || clean.startsWith(`${prefix}/`),
  )
}
