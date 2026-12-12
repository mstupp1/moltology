import React, { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRight, BookOpen, Plus, X } from 'lucide-react'
import { LandingAuthCtas, type LandingAuthCtasProps } from '@/components/LandingAuthCtas'
import { StoryImg } from '@/components/what-is-moltology/story/StoryPrimitives'
import { activeStepForProgress, clamp01, usePrefersReducedMotion, useScrollProgress } from '@/components/what-is-moltology/story/motion'
import { useNearViewport } from '@/hooks/useNearViewport'
import { getAssetUrl } from '@/lib/assets'
import { STAGE_ART } from '@/lib/stage-art'
import { DepthLayer, SectionBackdrop, SeamFade } from './HomeDepth'
import { HOME_BACKDROPS, HOME_FAQ, HOME_FINAL_IMAGE, HOME_MELT_MOMENTS, HOME_ROUTINE, HOME_STAGES } from './content'

const wrap = 'mx-auto max-w-6xl px-5 sm:px-8'
const split = 'grid items-center gap-8 lg:grid-cols-2 lg:gap-20'
const sectionTitle = 'mt-3 font-grotesk font-semibold tracking-tight text-ink text-3xl sm:text-5xl leading-tight [text-wrap:balance]'
const lede = 'mt-4 max-w-lg text-base text-ink-body leading-relaxed [text-wrap:pretty]'
const focus = 'rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow'
const textLink = `group mt-4 inline-flex min-h-11 items-center gap-2 font-medium text-sm text-cyan-glow hover:text-cyan-hover ${focus}`

function Arrow() {
  return <ArrowRight aria-hidden="true" className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-1" />
}

export function HomeQuiz() {
  const ref = useRef<HTMLElement>(null)
  const ready = useNearViewport(ref)
  return (
    <section ref={ref} aria-labelledby="home-quiz-title" className={`${wrap} ${split} py-12 sm:py-20`}>
      <div>
        <p className="eyebrow">Free Moltmax quiz</p>
        <h2 id="home-quiz-title" className={sectionTitle}>How well does your focus hold up?</h2>
        <p className={lede}>
          Answer 15 questions about interruptions, pressure and unfinished tasks. Get your score and three small changes to try today.
        </p>
        <Link to="/moltmax" className={`group mt-6 inline-flex min-h-12 items-center gap-3 bg-cyan-glow px-6 text-sm font-medium text-abyss hover:bg-cyan-hover ${focus}`}>
          Take the free quiz <Arrow />
        </Link>
        <p className="mt-3 text-sm text-ink-muted">About 4 minutes · No account needed</p>
      </div>
      <div className="aspect-[4/3] overflow-hidden rounded-panel">
        {ready && <img src={getAssetUrl('/images/quiz/q01_criticism.jpg')} alt="A lobster letting criticism bounce off its shell" decoding="async" className="size-full object-cover" />}
      </div>
    </section>
  )
}

const guideDismissed = 'moltology:homepage:guide-dismissed'

/** Keep the offer in the flow so it never covers the routine or a navigation control. */
function FieldManual({ onOpen }: { onOpen: () => void }) {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    try { setHidden(sessionStorage.getItem(guideDismissed) === '1') } catch { /* Storage is optional. */ }
  }, [])
  if (hidden) return null
  function dismiss() {
    setHidden(true)
    try { sessionStorage.setItem(guideDismissed, '1') } catch { /* Still dismissed for this visit. */ }
  }
  return (
    <div className="mt-6 flex max-w-sm items-center gap-2 border-t border-line-subtle pt-4">
      <button type="button" onClick={onOpen} className={`group inline-flex min-h-11 items-center gap-3 text-left text-sm text-ink-body hover:text-ink ${focus}`}>
        <BookOpen aria-hidden="true" className="size-5 shrink-0" /> Get the free Field Manual (PDF) <Arrow />
      </button>
      <button type="button" onClick={dismiss} aria-label="Hide field manual offer" className={`ml-auto grid size-11 shrink-0 place-items-center text-ink-muted hover:text-ink ${focus}`}>
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  )
}

export function HomeRoutine({ onOpenGuide }: { onOpenGuide: () => void }) {
  return (
    <section aria-labelledby="home-routine-title" className={`${wrap} ${split} py-10 sm:py-16`}>
      <div>
        <p className="eyebrow">Your first day</p>
        <h2 id="home-routine-title" className={sectionTitle}>Start with one small shed.</h2>
        <p className={lede}>Here are four of the eight tasks on your dashboard. Pick one that fits today. If you’re stuck, tell the Oracle what’s in the way.</p>
        <Link to="/oracle" className={textLink}>Ask the Oracle <Arrow /></Link>
        <FieldManual onOpen={onOpenGuide} />
      </div>
      <ol className="divide-y divide-line-subtle border-y border-line-subtle">
        {HOME_ROUTINE.map((task) => (
          <li key={task.key} className="grid grid-cols-[28%_1fr] gap-4 py-5">
            <span className="pt-1 text-sm text-ink-muted">{task.time}</span>
            <div>
              <h3 className="font-grotesk text-lg font-semibold text-ink">{task.title}</h3>
              <p className="mt-1 text-md leading-relaxed text-ink-body">{task.description}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function HomeStages() {
  const ref = useRef<HTMLElement>(null)
  const ready = useNearViewport(ref)
  return (
    <section ref={ref} aria-labelledby="home-stages-title" className={`${wrap} py-12 sm:py-20`}>
      <p className="eyebrow">Character progression</p>
      <h2 id="home-stages-title" className={sectionTitle}>Watch your shell grow.</h2>
      <p className={lede}>Complete daily tasks to earn XP and advance through four stages and twelve clearances.</p>
      <ol className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4 sm:gap-x-6">
        {HOME_STAGES.map((stage, index) => (
          <li key={stage.name}>
            <div className="aspect-square overflow-hidden rounded-card bg-surface-1">
              {ready && <img src={getAssetUrl(STAGE_ART[index + 1])} alt="" width={1254} height={1254} decoding="async" className="size-full object-cover" />}
            </div>
            <p className="eyebrow mt-4">Stage {index + 1}</p>
            <h3 className="mt-1 font-grotesk text-base font-semibold text-ink sm:text-xl">{stage.name}</h3>
            <p className="mt-1 text-sm text-ink-body">{stage.line}</p>
          </li>
        ))}
      </ol>
      <Link to="/character/progress" className={textLink}>Explore the stages <Arrow /></Link>
    </section>
  )
}

export function litMomentForProgress(progress: number, count: number): number {
  return activeStepForProgress(clamp01((progress - 0.3) / 0.4), count)
}

export function HomeIdea() {
  const list = useRef<HTMLOListElement>(null)
  const reduced = usePrefersReducedMotion()
  const ready = useNearViewport(list, '640px')
  const [lit, setLit] = useState(0)
  useScrollProgress(list, (p) => setLit(litMomentForProgress(p, HOME_MELT_MOMENTS.length)))
  return (
    <section aria-labelledby="home-idea-title" className="relative isolate overflow-hidden py-16 sm:py-28">
      {ready && <SectionBackdrop image={HOME_BACKDROPS.surface} position="50% 20%" tone="surface" />}
      <div className={`${wrap} ${split}`}>
        <div>
          <p className="eyebrow">Why crabs?</p>
          <h2 id="home-idea-title" className={sectionTitle}>Nature keeps turning things into crabs.</h2>
          <p className={lede}>
            Biologists call it carcinization. We borrow the shell to protect your time and the claws to hold on to one task until it’s done.
          </p>
          <Link to="/what-is-moltology" className={textLink}>Read the whole story <Arrow /></Link>
        </div>
        <div>
          <p className="eyebrow mb-5">Sound familiar?</p>
          <ol ref={list} className="space-y-5" aria-label="Moments of the melt">
            {HOME_MELT_MOMENTS.map((moment, index) => (
              <li key={moment} className={`border-l-2 pl-5 font-grotesk text-lg leading-snug sm:text-xl ${reduced || index === lit ? 'border-crimson-text text-ink' : 'border-line-subtle text-ink-body'}`}>
                {moment}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}

export function HomeCommunity() {
  return (
    <section aria-labelledby="home-community-title" className="relative isolate overflow-hidden py-12 sm:py-20">
      <div className="home-community-water absolute inset-0 -z-10" aria-hidden="true" />
      <SeamFade />
      <div className={`${wrap} ${split}`}>
        <div>
          <p className="eyebrow">Community</p>
          <h2 id="home-community-title" className={sectionTitle}>What did you shed today?</h2>
        </div>
        <div>
          <p className="max-w-lg text-base leading-relaxed text-ink-body">
            An unread newsletter counts. So does a meeting that could have been a message. Share a small win, ask for help or borrow a routine from another member.
          </p>
          <Link to="/forum" className={textLink}>Browse the forum <Arrow /></Link>
        </div>
      </div>
    </section>
  )
}

export const HomeFaq: React.FC = () => (
  <section aria-labelledby="home-faq-title" className="relative isolate overflow-hidden py-12 sm:py-20">
    <div
      className="absolute inset-0 -z-10"
      style={{
        background:
          'radial-gradient(ellipse 45% 40% at 22% 18%, rgba(0, 195, 255, 0.1), transparent 70%), radial-gradient(ellipse 40% 35% at 75% 85%, rgba(0, 255, 204, 0.05), transparent 70%)',
      }}
      aria-hidden="true"
    />
    <DepthLayer kind="shafts" className="-z-10 opacity-40" />
    <SeamFade />
    <div className="max-w-6xl mx-auto px-5 sm:px-8 grid lg:grid-cols-[0.8fr_1.2fr] gap-12 lg:gap-20">
      <div>
        <p className="eyebrow">Questions</p>
        <h2 id="home-faq-title" className={sectionTitle}>
          Before you dive in.
        </h2>
      </div>
      <div className="space-y-3">
        {HOME_FAQ.map((item) => (
          <details
            key={item.question}
            className="group rounded-card border border-line-subtle bg-surface-1 lit-surface px-5 sm:px-6 transition-colors hover:border-line open:border-line"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 sm:py-6 font-grotesk font-semibold text-lg sm:text-xl text-ink hover:text-cyan-glow transition-colors [&::-webkit-details-marker]:hidden focus:outline-hidden focus-visible:text-cyan-glow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow rounded-control">
              {item.question}
              <Plus
                className="h-5 w-5 shrink-0 text-cyan-glow transition-transform duration-150 motion-reduce:transition-none group-open:rotate-45"
                aria-hidden="true"
              />
            </summary>
            <p className="pb-6 -mt-1 max-w-2xl text-base text-ink-body leading-relaxed [text-wrap:pretty]">{item.answer}</p>
          </details>
        ))}
      </div>
    </div>
  </section>
)

/* ── The invitation ──────────────────────────────────────────────────── */

export function HomeFinalCta(props: Omit<LandingAuthCtasProps, 'variant'>) {
  const ref = useRef<HTMLElement>(null)
  const ready = useNearViewport(ref)
  return (
    <section ref={ref} aria-labelledby="home-final-title" className="relative px-5 sm:px-8 pb-16 sm:pb-20">
      <div className="relative isolate mx-auto max-w-6xl overflow-hidden rounded-panel border border-line-subtle bg-surface-1">
        <div className="absolute inset-0 -z-10" aria-hidden="true">
          {ready && <StoryImg image={HOME_FINAL_IMAGE} className="home-final-art size-full object-cover" />}
          <div className="home-final-vignette absolute inset-0" />
        </div>
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-abyss via-abyss/80 to-transparent md:bg-gradient-to-r md:via-abyss/65" aria-hidden="true" />
        <div className="px-6 pb-10 pt-44 sm:p-14 lg:p-16">
          <h2 id="home-final-title" className={sectionTitle}>Ready for your first molt?</h2>
          <p className={lede}>Join free to save your progress, or look around as a guest.</p>
          <div className="mt-7 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4">
            <LandingAuthCtas variant="bottom" {...props} />
          </div>
          <Link to="/guide" className={textLink}>Get the free Field Manual <Arrow /></Link>
        </div>
      </div>
    </section>
  )
}
