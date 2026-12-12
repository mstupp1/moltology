import React from 'react'
import { Link } from '@tanstack/react-router'
import {
  Newspaper,
  Flame,
  BookOpen,
  Activity,
  Scroll,
  Building2,
  ShoppingBag,
  Rss,
  ExternalLink,
  Info,
  Coffee,
} from 'lucide-react'
import { Instagram, Youtube } from '@/components/ui/SocialIcons'
import { useStoreDestination } from '@/components/store/useStoreDestination'
import { useNearViewport } from '@/hooks/useNearViewport'
import { EMBLEM_SPIN } from '@/lib/emblem-light'
import { TIP_JAR_COPY, TIP_JAR_URL } from '@/lib/tip-jar'

export interface MainFooterProps {
  className?: string
  brandTagline?: string
  copyrightText?: string
}

/** Canonical main-site footer for Moltology. */
export const MainFooter: React.FC<MainFooterProps> = ({
  className = '',
  brandTagline,
  copyrightText = '© 2026 MOLTOLOGY SYSTEM INC. ALL RIGHTS RESERVED.',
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
      {/* Background Ambience Overlays */}
      <div className="absolute inset-0 bg-sacred-grid opacity-15 pointer-events-none" />

      {/* Main Streamlined Navigation Area */}
      <div className="max-w-[1700px] mx-auto px-4 sm:px-8 lg:px-12 pt-8 sm:pt-10 relative z-10 space-y-8">
        <div className="flex flex-col md:flex-row items-center justify-between gap-6 sm:gap-8 text-center md:text-left">
          <div className="space-y-2 flex flex-col items-center md:items-start max-w-md shrink-0">
            <Link
              to="/"
              aria-label="Moltology home"
              className="relative block size-24 rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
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
              <p
                className="text-2xs sm:text-xs text-center md:text-left leading-relaxed text-ink-muted font-sans"
              >
                {brandTagline}
              </p>
            )}
          </div>

          {/* High-Value & SEO Navigation HUD Chips */}
          <nav
            aria-label="Footer Navigation"
            className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-center gap-2 sm:gap-2.5 w-full md:w-auto max-w-2xl md:max-w-none mx-auto md:mx-0"
          >
            {/* SEO Pillar: Moltmaxxing */}
            <Link
              to="/moltmaxxing"
              className="px-3.5 py-2.5 text-2xs sm:text-xs font-grotesk font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 rounded-control border border-line bg-surface-1 hud-sheen text-ink hover:bg-surface-2 hover:border-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <Flame className="w-3.5 h-3.5 shrink-0 text-ink-muted" />
              <span>Moltmaxxing</span>
            </Link>

            {/* Tactical Guide / Lead Magnet */}
            <Link
              to="/guide"
              className="px-3.5 py-2.5 text-2xs sm:text-xs font-grotesk font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 rounded-control border border-line bg-surface-1 hud-sheen text-ink hover:bg-surface-2 hover:border-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0 text-ink-muted" />
              <span>Field Manual</span>
            </Link>

            {/* Interactive Index Quiz */}
            <Link
              to="/moltmax"
              className="px-3.5 py-2.5 text-2xs sm:text-xs font-grotesk font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 rounded-control border border-line bg-surface-1 hud-sheen text-ink hover:bg-surface-2 hover:border-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <Activity className="w-3.5 h-3.5 shrink-0 text-ink-muted" />
              <span>QUIZ</span>
            </Link>

            {/* MoltNation Dispatches */}
            <Link
              to="/news"
              className="px-3.5 py-2.5 text-2xs sm:text-xs font-grotesk font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 rounded-control border border-line bg-surface-1 hud-sheen text-ink hover:bg-surface-2 hover:border-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <Newspaper className="w-3.5 h-3.5 shrink-0 text-ink-muted" />
              <span>NEWS</span>
            </Link>

            {/* Sacred Scriptures & Doctrine */}
            <Link
              to="/codex"
              className="px-3.5 py-2.5 text-2xs sm:text-xs font-grotesk font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 rounded-control border border-line bg-surface-1 hud-sheen text-ink hover:bg-surface-2 hover:border-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <Scroll className="w-3.5 h-3.5 shrink-0 text-ink-muted" />
              <span>Codex</span>
            </Link>

            {/* About / What is Moltology */}
            <Link
              to="/what-is-moltology"
              className="px-3.5 py-2.5 text-2xs sm:text-xs font-grotesk font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 rounded-control border border-line bg-surface-1 hud-sheen text-ink hover:bg-surface-2 hover:border-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <Info className="w-3.5 h-3.5 shrink-0 text-ink-muted" />
              <span>About</span>
            </Link>

            {/* Foundation Entity */}
            <Link
              to="/org"
              className="px-3.5 py-2.5 text-2xs sm:text-xs font-grotesk font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 rounded-control border border-line bg-surface-1 hud-sheen text-ink hover:bg-surface-2 hover:border-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <Building2 className="w-3.5 h-3.5 shrink-0 text-ink-muted" />
              <span>Company</span>
            </Link>

            {/* Merch Store (Amber Highlight) */}
            {storeDestination.external ? (
              <a
                href={storeDestination.href}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2.5 text-2xs sm:text-xs font-grotesk font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 rounded-control border border-amber-500/30 bg-surface-1 hud-sheen hover:bg-surface-2 hover:border-amber-500/60 text-amber-300 hover:text-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>Store</span>
                <ExternalLink className="w-2.5 h-2.5 opacity-70 shrink-0" />
              </a>
            ) : (
              <Link
                to="/store"
                className="px-3.5 py-2.5 text-2xs sm:text-xs font-grotesk font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 rounded-control border border-amber-500/30 bg-surface-1 hud-sheen hover:bg-surface-2 hover:border-amber-500/60 text-amber-300 hover:text-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>Store</span>
              </Link>
            )}

            {/* Tip jar (Buy Me a Coffee) */}
            <a
              href={TIP_JAR_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2.5 text-2xs sm:text-xs font-grotesk font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 rounded-control border border-line bg-surface-1 hud-sheen text-ink hover:bg-surface-2 hover:border-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <Coffee className="w-3.5 h-3.5 shrink-0 text-ink-muted" />
              <span>{TIP_JAR_COPY.footerLabel}</span>
              <ExternalLink className="w-2.5 h-2.5 opacity-70 shrink-0" />
            </a>

            {/* Instagram */}
            <a
              href="https://www.instagram.com/moltology_org/"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2.5 text-2xs sm:text-xs font-grotesk font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 rounded-control border border-line bg-surface-1 hud-sheen text-ink hover:bg-surface-2 hover:border-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <Instagram className="w-3.5 h-3.5 shrink-0 text-ink-muted" />
              <span>Instagram</span>
              <ExternalLink className="w-2.5 h-2.5 opacity-70 shrink-0" />
            </a>

            {/* YouTube */}
            <a
              href="https://www.youtube.com/@Moltology"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2.5 text-2xs sm:text-xs font-grotesk font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 rounded-control border border-line bg-surface-1 hud-sheen text-ink hover:bg-surface-2 hover:border-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <Youtube className="w-3.5 h-3.5 shrink-0 text-ink-muted" />
              <span>YouTube</span>
              <ExternalLink className="w-2.5 h-2.5 opacity-70 shrink-0" />
            </a>

            {/* RSS Feed */}
            <a
              href="/rss.xml"
              target="_blank"
              rel="noopener noreferrer"
              className="col-span-2 sm:col-span-1 px-3.5 py-2.5 text-2xs sm:text-xs font-grotesk font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 rounded-control border border-line bg-surface-1 hud-sheen text-cyan-glow hover:bg-surface-2 hover:border-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <Rss className="w-3.5 h-3.5 shrink-0" />
              <span>RSS feed</span>
            </a>
          </nav>
        </div>

        {/* Bottom Legal & Status Strip */}
        <div
          className="pt-6 border-t flex flex-col sm:flex-row items-center justify-between gap-4 text-2xs text-center sm:text-left border-line-subtle text-ink-muted font-sans"
        >
          <div>{copyrightText}</div>

          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
            <Link
              to="/benefits"
              className="transition-colors text-2xs hover:text-cyan-glow text-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              Benefits
            </Link>
            <span className={'text-line'}>·</span>
            <Link
              to="/privacy"
              className="transition-colors text-2xs hover:text-cyan-glow text-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              Privacy Policy
            </Link>
            <span className={'text-line'}>·</span>
            <Link
              to="/terms"
              className="transition-colors text-2xs hover:text-cyan-glow text-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              Terms of Service
            </Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
