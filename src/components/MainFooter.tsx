import React from 'react'
import { Link } from '@tanstack/react-router'
import { ExternalLink } from 'lucide-react'
import { useStoreDestination } from '@/components/store/useStoreDestination'
import { useNearViewport } from '@/hooks/useNearViewport'
import { EMBLEM_SPIN } from '@/lib/emblem-light'
import { TIP_JAR_COPY, TIP_JAR_URL } from '@/lib/tip-jar'

export interface MainFooterProps {
  className?: string
  brandTagline?: string
  copyrightText?: string
}

const linkClass =
  'inline-flex min-h-8 items-center gap-1.5 text-ui text-ink-muted hover:text-ink transition-colors rounded-chip focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow'

/** Canonical main-site footer for Moltology. */
export const MainFooter: React.FC<MainFooterProps> = ({
  className = '',
  brandTagline,
  copyrightText = '© 2026 Moltology System Inc. All rights reserved.',
}) => {
  const storeDestination = useStoreDestination()
  const footerRef = React.useRef<HTMLElement>(null)
  const showEmblem = useNearViewport(footerRef)

  return (
    <footer
      ref={footerRef}
      className={`w-full border-t text-xs relative z-20 overflow-hidden pb-28 sm:pb-12 transition-colors bg-abyss border-line-subtle text-ink-muted font-sans ${className}`}
      aria-label="Main Navigation Footer"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 pt-10 sm:pt-12 relative z-10 space-y-10">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-10 lg:gap-16">
          {/* Brand emblem */}
          <div className="flex flex-col items-start gap-3 max-w-xs shrink-0">
            <Link
              to="/"
              aria-label="Moltology home"
              className="relative block size-20 sm:size-24 rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <picture className="emblem-turntable">
                <source media="(prefers-reduced-motion: reduce)" srcSet={EMBLEM_SPIN.still} />
                <img
                  src={showEmblem ? EMBLEM_SPIN.src : EMBLEM_SPIN.still}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  className="block size-full"
                />
              </picture>
            </Link>

            {brandTagline && (
              <p className="text-xs leading-relaxed text-ink-muted font-sans">
                {brandTagline}
              </p>
            )}
          </div>

          {/* Grouped editorial navigation */}
          <nav
            aria-label="Footer Navigation"
            className="grid grid-cols-2 sm:grid-cols-4 gap-x-8 gap-y-6 flex-1 max-w-3xl"
          >
            <div className="space-y-2">
              <p className="eyebrow">Practice</p>
              <ul className="space-y-1">
                <li>
                  <Link to="/moltmaxxing" className={linkClass}>
                    Moltmaxxing
                  </Link>
                </li>
                <li>
                  <Link to="/guide" className={linkClass}>
                    Field Manual
                  </Link>
                </li>
                <li>
                  <Link to="/moltmax" className={linkClass}>
                    Quiz
                  </Link>
                </li>
                <li>
                  <Link to="/codex" className={linkClass}>
                    Codex
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <p className="eyebrow">Community</p>
              <ul className="space-y-1">
                <li>
                  <Link to="/news" className={linkClass}>
                    News
                  </Link>
                </li>
                <li>
                  <Link to="/forum" className={linkClass}>
                    Forum
                  </Link>
                </li>
                <li>
                  <Link to="/benefits" className={linkClass}>
                    Benefits
                  </Link>
                </li>
                <li>
                  <a href="/rss.xml" target="_blank" rel="noopener noreferrer" className={linkClass}>
                    RSS feed
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <p className="eyebrow">Organization</p>
              <ul className="space-y-1">
                <li>
                  <Link to="/what-is-moltology" className={linkClass}>
                    About
                  </Link>
                </li>
                <li>
                  <Link to="/org" className={linkClass}>
                    Company
                  </Link>
                </li>
                <li>
                  {storeDestination.external ? (
                    <a
                      href={storeDestination.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${linkClass} text-amber-300/90 hover:text-amber-200`}
                    >
                      <span>Store</span>
                      <ExternalLink className="w-3 h-3 opacity-70 shrink-0" aria-hidden="true" />
                    </a>
                  ) : (
                    <Link to="/store" className={`${linkClass} text-amber-300/90 hover:text-amber-200`}>
                      Store
                    </Link>
                  )}
                </li>
                <li>
                  <a
                    href={TIP_JAR_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    <span>{TIP_JAR_COPY.footerLabel}</span>
                    <ExternalLink className="w-3 h-3 opacity-70 shrink-0" aria-hidden="true" />
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <p className="eyebrow">Follow</p>
              <ul className="space-y-1">
                <li>
                  <a
                    href="https://www.instagram.com/moltology_org/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    <span>Instagram</span>
                    <ExternalLink className="w-3 h-3 opacity-70 shrink-0" aria-hidden="true" />
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.youtube.com/@Moltology"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    <span>YouTube</span>
                    <ExternalLink className="w-3 h-3 opacity-70 shrink-0" aria-hidden="true" />
                  </a>
                </li>
              </ul>
            </div>
          </nav>
        </div>

        {/* Bottom legal strip */}
        <div className="pt-6 border-t border-line-subtle flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-center sm:text-left text-ink-muted font-sans">
          <div>{copyrightText}</div>

          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
            <Link
              to="/privacy"
              className="transition-colors hover:text-ink text-ink-muted rounded-chip focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              Privacy Policy
            </Link>
            <span className="text-line">·</span>
            <Link
              to="/terms"
              className="transition-colors hover:text-ink text-ink-muted rounded-chip focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              Terms of Service
            </Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
