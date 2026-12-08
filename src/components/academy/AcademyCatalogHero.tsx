import { ArrowDown } from 'lucide-react'
import { academyButtonLink } from '@/components/academy/AcademyChrome'
import { getAssetUrl } from '@/lib/assets'

const CLASSROOM_ART = getAssetUrl('images/academy/academy-classroom-hero-v2.png')

export function AcademyCatalogHero({ hasCourses }: { hasCourses: boolean }) {
  return (
    <section
      aria-labelledby="academy-title"
      className="hud-page-hero-top hud-band-hero grid overflow-hidden border-line-subtle bg-surface-2 md:grid-cols-[minmax(0,3fr)_minmax(0,7fr)]"
    >
      <div className="order-2 self-center space-y-3 px-[var(--hud-band-inset,1rem)] py-4 sm:py-5 md:order-first lg:py-7">
        <h1 id="academy-title" className="font-grotesk text-2xl font-medium tracking-tight text-ink sm:text-3xl">
          Academy
        </h1>
        <p className="max-w-xs text-sm leading-relaxed text-ink-body">
          Learn the daily practice, one lesson at a time.
        </p>
        {hasCourses ? (
          <a href="#courses" className={academyButtonLink('secondary', 'md')}>
            Browse courses
            <ArrowDown className="size-3.5" aria-hidden="true" />
          </a>
        ) : null}
      </div>
      <div className="relative order-1 self-center md:order-2">
        <img
          src={CLASSROOM_ART}
          alt="Juno teaches Kit and Nell the four stages of Moltology. The board shows Larval, Soft-Shed, Exoshell Born, and Full Carcinization as both students take notes."
          width={1937}
          height={812}
          fetchPriority="high"
          className="block h-auto w-full"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 hidden w-16 bg-gradient-to-r from-surface-2 to-transparent md:block"
        />
      </div>
    </section>
  )
}
