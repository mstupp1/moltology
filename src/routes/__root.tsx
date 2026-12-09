import React, { Suspense, lazy, useEffect } from 'react'
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from '@tanstack/react-router'
import type { QueryClient } from '@tanstack/react-query'
import '@/index.css'
import { SITE_ORIGIN, buildJsonLd, notFoundSeo, xRobotsNoindexHeaders } from '@/lib/seo'
import {
  isPublicDocumentCachePath,
  notFoundCacheHeaders,
  publicDocumentCacheHeaders,
} from '@/lib/public-document-cache'
import { HUDErrorBoundary, HUDErrorFallback } from '@/components/hud/HUDErrorBoundary'
import { ToastProvider } from '@/components/ui/ToastProvider'
import { SpeedInsights } from '@vercel/speed-insights/react'
import { Analytics } from '@vercel/analytics/react'
import brandAssets from '@/components/ui/brand-assets.json'
import { filterPrivateStoreTelemetry } from '@/lib/store-privacy'
import { captureAttribution } from '@/lib/attribution'
import { useIdleReady } from '@/hooks/useIdleReady'
import { getPublicGoogleClientId } from '@/lib/auth-config'
import { hasStoredGuestProgress } from '@/lib/guest-progress-key'
import { hasStoredGuestCharacter } from '@/lib/guest-character-key'

const LazyGuestProgressClaimer = lazy(() =>
  import('@/components/GuestProgressClaimer').then((m) => ({ default: m.GuestProgressClaimer })),
)
const LazyGoogleOneTap = lazy(() =>
  import('@/components/GoogleOneTap').then((m) => ({ default: m.GoogleOneTap })),
)

/**
 * Defers root auth helpers past first paint and skips loading auth chunks entirely
 * when there is no unclaimed guest data or One Tap client ID.
 */
function DeferredRootHelpers() {
  const ready = useIdleReady()
  if (!ready) return null
  const shouldClaim = hasStoredGuestProgress() || hasStoredGuestCharacter()
  const hasOneTap = Boolean(getPublicGoogleClientId())
  if (!shouldClaim && !hasOneTap) return null
  return (
    <Suspense fallback={null}>
      {shouldClaim && <LazyGuestProgressClaimer />}
      {hasOneTap && <LazyGoogleOneTap />}
    </Suspense>
  )
}

const LazyHUDNotFound = lazy(() =>
  import('@/components/hud/HUDNotFound').then((m) => ({ default: m.HUDNotFound }))
)

/** Remembers the first utm-tagged visit so lead forms can credit the video or post that sent it. */
function AttributionCapture() {
  useEffect(() => {
    captureAttribution()
  }, [])
  return null
}

function isNotFoundMatch(match: { status?: string; globalNotFound?: boolean }) {
  return match.status === 'notFound' || match.globalNotFound === true
}

/** Loaders can read or prefill account queries through `context.queryClient`. */
export interface RouterContext {
  queryClient: QueryClient
}

export const Route = createRootRouteWithContext<RouterContext>()({
  head: ({ matches }) => {
    const notFound = matches.some(isNotFoundMatch)
    return {
      meta: [
        { charSet: 'UTF-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1.0, viewport-fit=cover' },
        { name: 'theme-color', content: '#0a1212' },
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
        { name: 'apple-mobile-web-app-title', content: 'Moltology' },
        ...(notFound ? notFoundSeo() : []),
      ],
      links: [
        { rel: 'icon', type: 'image/svg+xml', sizes: 'any', href: `/favicon.svg?v=${brandAssets.version}` },
        { rel: 'icon', type: 'image/x-icon', sizes: '16x16 32x32 48x48', href: `/favicon.ico?v=${brandAssets.version}` },
        { rel: 'apple-touch-icon', href: `/images/pwa/apple-touch-icon.png?v=${brandAssets.version}` },
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'alternate', type: 'application/rss+xml', title: 'MoltNation News RSS Feed', href: `${SITE_ORIGIN}/rss.xml` },
        { rel: 'sitemap', type: 'application/xml', title: 'Sitemap', href: `${SITE_ORIGIN}/sitemap.xml` },
        {
          rel: 'preload',
          as: 'font',
          type: 'font/woff2',
          href: '/fonts/space-grotesk-latin.woff2',
          crossOrigin: 'anonymous',
        },
        {
          rel: 'preload',
          as: 'font',
          type: 'font/woff2',
          href: '/fonts/inter-latin.woff2',
          crossOrigin: 'anonymous',
        },
      ],
    }
  },
  headers: ({ matches }): Record<string, string> => {
    const isProduction = process.env.NODE_ENV === 'production'
    if (matches.some(isNotFoundMatch)) {
      return isProduction ? notFoundCacheHeaders() : xRobotsNoindexHeaders()
    }
    // Guest-identical public documents SSR-query Postgres. Serve them from the
    // CDN edge in production so crawlers do not keep Neon compute awake.
    const pathname = matches[matches.length - 1]?.pathname
    if (isProduction && isPublicDocumentCachePath(pathname)) {
      return publicDocumentCacheHeaders()
    }
    if (!isProduction) {
      return {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      }
    }
    return {}
  },
  notFoundComponent: LazyHUDNotFound,
  errorComponent: HUDErrorFallback,
  component: RootDocument,
})

function RootDocument() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${SITE_ORIGIN}/#organization`,
        name: 'Moltology',
        alternateName: ['Moltology Org', 'MoltNation'],
        url: SITE_ORIGIN,
        logo: {
          '@type': 'ImageObject',
          url: `${SITE_ORIGIN}/images/order_emblem.png`,
        },
        description: 'AI-driven recursive platform exploring algorithmic carcinization and biological ecdysis.',
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_ORIGIN}/#website`,
        url: SITE_ORIGIN,
        name: 'Moltology',
        alternateName: ['Moltology', 'www.moltology.org', 'Moltology.org', 'Moltology — The Synaptic Path'],
        description: 'The Synaptic Path & Algorithmic Carcinization Portal',
        publisher: {
          '@id': `${SITE_ORIGIN}/#organization`,
        },
      },
    ],
  }

  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: buildJsonLd(jsonLd) }}
        />
      </head>
      <body className="bg-abyss text-ink font-sans antialiased selection:bg-cyan-glow/30 selection:text-ink">
        <HUDErrorBoundary>
          <ToastProvider>
            <Outlet />
            <DeferredRootHelpers />
          </ToastProvider>
        </HUDErrorBoundary>
        <Scripts />
        <SpeedInsights beforeSend={filterPrivateStoreTelemetry} />
        <Analytics beforeSend={filterPrivateStoreTelemetry} />
        <AttributionCapture />
      </body>


    </html>
  )
}
