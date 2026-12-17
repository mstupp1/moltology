import React, { useRef } from 'react'
import { LandingAuthCtas, type LandingAuthCtasProps } from '@/components/LandingAuthCtas'
import { DevicePreviewCarousel } from '@/components/home/DevicePreviewCarousel'
import { HeroParticleField } from '@/components/home/hero-particles/HeroParticleField'
import { HeroSea, HeroSky } from '@/components/home/HeroSeascape'

/**
 * Homepage opening frame: what Moltology is in one look, the two ways in, a shell calcifying out
 * of the noise, and a peek at the dashboard rising out of the deep. The headline is never faded
 * in, so it is the first paint and the page's largest contentful element.
 */
export const HomeHero: React.FC<Omit<LandingAuthCtasProps, 'variant'>> = (props) => {
  const sectionRef = useRef<HTMLElement>(null)
  const shellRef = useRef<HTMLDivElement>(null)
  const waterRef = useRef<HTMLCanvasElement>(null)

  return (
    <section
      ref={sectionRef}
      aria-labelledby="home-hero-title"
      className="home-hero relative isolate w-full overflow-hidden bg-abyss"
    >
      <div className="relative pt-24 sm:pt-28 lg:pt-24">
        {/*
          A server-rendered night sky sits behind the shell and copy on first paint, and the sea
          hangs from the shell's box below. The particle canvas loads after hydration, above the
          sea and below the copy; nothing between them forms a stacking context, so those z-index
          values all share this section's. The stage ends above the device preview.
        */}
        <div className="home-hero-stage absolute inset-x-0 top-0 -bottom-16 pointer-events-none select-none" aria-hidden="true">
          <HeroSky />
          <HeroParticleField anchorRef={shellRef} hostRef={sectionRef} waterRef={waterRef} className="absolute inset-0 z-[2] h-full w-full" />
        </div>

        <div className="relative mx-auto max-w-[1280px] px-4 sm:px-8 flex flex-col lg:grid lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] lg:items-center lg:gap-6 lg:min-h-[min(64svh,680px)]">
          <div
            ref={shellRef}
            className="home-hero-shell order-2 relative mx-auto mt-3 w-full max-w-[400px] aspect-[1/0.72] sm:max-w-[460px] lg:m-0 lg:max-w-[600px] lg:aspect-square lg:justify-self-center"
            aria-hidden="true"
          >
            <HeroSea />
          </div>

          <div className="home-hero-copy relative z-[3] order-1 text-center lg:text-left">
            <h1
              id="home-hero-title"
              className="home-hero-title font-grotesk font-semibold tracking-[-0.035em] text-white text-[clamp(3rem,13vw,4.5rem)] sm:text-[clamp(4.25rem,8vw,6.75rem)] lg:text-[clamp(4rem,5.6vw,6rem)] leading-[0.95] [text-shadow:0_10px_40px_rgba(0,0,0,0.85)]"
            >
              <span className="block whitespace-nowrap">Shed the noise.</span>
              <span className="home-hero-gradient block pb-[0.08em] [text-shadow:none]">Grow a shell.</span>
            </h1>

            <p className="home-hero-rise mt-5 mx-auto lg:mx-0 max-w-lg text-base sm:text-lg text-ink-body leading-relaxed [text-wrap:pretty]">
              Moltology is a free practice and community for people who are tired of melting into their
              notifications. Build daily routines, protect your focus, and finish what you start, one small
              shed at a time.
            </p>
            <div className="mt-7 flex items-center justify-center lg:justify-start gap-3 sm:gap-4 min-h-[50px] sm:min-h-[54px]">
              <LandingAuthCtas variant="hero" {...props} />
            </div>
            <p className="mt-3 text-sm text-ink-body">Free to join. No card needed.</p>
          </div>
        </div>
      </div>

      {/* WebGL water, placed over the CSS sea's horizon once it loads (see hero-particles/water.ts). */}
      <canvas ref={waterRef} className="home-hero-water absolute inset-x-0 top-0 z-[1] h-0 w-full pointer-events-none" aria-hidden="true" />

      {/* The device preview rises out of the deep and settles flat as it scrolls into view. */}
      <div className="relative z-10 mt-5 sm:mt-8 lg:mt-12 px-4 sm:px-8 [perspective:1800px]">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-12 bottom-0 bg-gradient-to-b from-transparent via-abyss/90 via-15% to-abyss" />
        <div className="home-hero-device relative mx-auto max-w-[340px] sm:max-w-[1180px]">
          <DevicePreviewCarousel />
          {/* Only the last stretch sinks into the page colour, so the screenshot stays readable. Wider than the device so its ring and glow fade too, leaving no edge where the next section starts. */}
          <div className="absolute -inset-x-16 -bottom-px z-20 h-24 sm:h-32 bg-gradient-to-t from-abyss from-[10%] via-abyss/60 to-transparent pointer-events-none" aria-hidden="true" />
        </div>
      </div>
    </section>
  )
}
