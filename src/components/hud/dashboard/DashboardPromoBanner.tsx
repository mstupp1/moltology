import React, { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { getAssetUrl } from '@/lib/assets'
import { cn } from '@/lib/utils'
import { DASHBOARD_FOCUS } from './DashboardPanel'

export interface DashboardPromo {
  id: string
  eyebrow: string
  title: string
  description: string
  ctaText: string
  to: string
  image: string
}

/** Real places only: every slide opens a page that exists today. No offers that are not on sale. */
export const DASHBOARD_PROMOS: DashboardPromo[] = [
  {
    id: 'start-here',
    eyebrow: 'Start here',
    title: 'Four stages. Twelve clearances.',
    description: 'See where you are on the descent and what opens next.',
    ctaText: 'See the stages',
    to: '/character/progress',
    image: getAssetUrl('images/dashboard/carousel/start-here-2026-12-15.png'),
  },
  {
    id: 'academy',
    eyebrow: 'Academy',
    title: 'Learn the shed before you need it.',
    description: 'Courses, lectures and certifications, at your own depth.',
    ctaText: 'Browse courses',
    to: '/academy',
    image: getAssetUrl('images/dashboard/carousel/academy-2026-12-15.png'),
  },
  {
    id: 'chassis',
    eyebrow: 'Character',
    title: 'Armor for the pressure below.',
    description: 'Equip gear from your vault and check your stats.',
    ctaText: 'Open character',
    to: '/character',
    image: getAssetUrl('images/dashboard/carousel/chassis-2026-12-15.png'),
  },
]

const NAV_BUTTON = cn(
  'inline-flex items-center justify-center w-8 h-8 rounded-control text-ink-muted hover:text-ink hover:bg-surface-3 transition-colors',
  DASHBOARD_FOCUS,
)

/** A small banner the member moves through by hand. It never rotates on its own. */
export function DashboardPromoBanner({ promos = DASHBOARD_PROMOS }: { promos?: DashboardPromo[] }) {
  const [index, setIndex] = useState(0)
  if (promos.length === 0) return null
  const promo = promos[index % promos.length]
  const step = (delta: number) => setIndex((i) => (i + delta + promos.length) % promos.length)

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured"
      data-testid="dashboard-promo"
      className="rounded-card border border-line-subtle bg-surface-1 hud-sheen overflow-hidden grid grid-rows-[minmax(48cqw,1fr)_auto] @min-[34rem]:min-h-50 @min-[34rem]:grid-cols-[clamp(13rem,38%,22rem)_minmax(0,1fr)] @min-[34rem]:grid-rows-1"
    >
      <div className="relative bg-abyss">
        <img
          key={promo.id}
          src={promo.image}
          alt=""
          loading="lazy"
          decoding="async"
          className={cn(
            'absolute inset-0 w-full h-full object-cover @min-[34rem]:object-center animate-in fade-in duration-300',
            promo.id === 'academy' ? 'object-top' : 'object-[center_35%]',
          )}
        />
        <div className="absolute inset-0 @min-[34rem]:bg-gradient-to-r from-transparent via-transparent to-surface-1/80 pointer-events-none" />
      </div>

      <div className="p-4 lg:p-5 flex flex-col justify-center gap-3 min-w-0" aria-live="polite">
        <div className="space-y-1 min-w-0">
          <p className="eyebrow">{promo.eyebrow}</p>
          <h2 className="font-grotesk text-lg font-semibold text-ink leading-snug">{promo.title}</h2>
          <p className="text-xs text-ink-body leading-relaxed @min-[34rem]:min-h-[2lh]">{promo.description}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to={promo.to}
            className={cn(
              'inline-flex items-center gap-2 min-h-8 px-3 rounded-control border border-line bg-surface-1 hud-sheen text-ink font-grotesk text-2xs font-semibold hover:bg-surface-2 hover:border-line-strong transition-colors',
              DASHBOARD_FOCUS,
            )}
          >
            {promo.ctaText}
            <ArrowRight className="w-3.5 h-3.5 text-cyan-glow" aria-hidden="true" />
          </Link>
          {promos.length > 1 && (
            <div className="ml-auto flex items-center gap-0.5 rounded-control border border-line-subtle bg-abyss/40">
              <button type="button" className={NAV_BUTTON} onClick={() => step(-1)} aria-label="Previous feature">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-2xs text-ink-muted tabular-nums min-w-[2.25rem] text-center" data-testid="dashboard-promo-position">
                {index + 1} / {promos.length}
              </span>
              <button type="button" className={NAV_BUTTON} onClick={() => step(1)} aria-label="Next feature">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
