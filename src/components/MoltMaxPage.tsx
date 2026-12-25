import React, { useRef, useState } from 'react'
import { requestOneTap } from '@/lib/one-tap'
import { ArrowRight, BookOpen, CheckCircle2, Clock, ListChecks, Lock, Sparkles, Terminal } from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { PublicHeader } from '@/components/PublicHeader'
import { AuthModal } from '@/components/AuthModal'
import { MainFooter } from '@/components/MainFooter'
import { useAuthSession } from '@/hooks/useAuthSession'
import { getAuthJWTToken } from '@/lib/jwt'
import { updateUserStatsFn } from '@/lib/server/api'
import { useToast } from '@/components/ui/ToastProvider'
import { HeroBackground } from '@/components/ui/HeroBackground'
import { type QuizAnswers, computeMoltmaxResult, MOLTMAX_QUESTIONS, type MoltmaxResult } from '@/lib/moltmax-quiz'
import { getAssetUrl } from '@/lib/assets'
import { requestGuestAuditSave, saveGuestAudit } from '@/lib/guest-progress'
import { GUEST_AUDIT_CLAIMED_EVENT } from '@/lib/guest-progress-key'
import '@/styles/crt.css'
import '@/styles/hud-chrome.css'
import '@/styles/pbr-textures.css'
import { QuizQuestionCard } from './moltmax/QuizQuestionCard'
import { QuizResultsReveal } from './moltmax/QuizResultsReveal'
import { VectorCarapaceDiagram } from './moltmax/VectorCarapaceDiagram'

type PageMode = 'hero' | 'quiz' | 'results'

const howItWorks = [
  {
    eyebrow: 'Answer',
    title: 'Spot your patterns',
    description: 'From competing pings to unfinished tasks, answer fifteen everyday dilemmas to explore how you handle distraction, pressure, and change.',
    bullets: ['No trick questions', 'Answer at your own pace', 'Revisit any answer'],
    image: '/images/moltmax/moltmax-how-it-works-answer-v2.webp',
    imageAlt: 'A friendly lobster at a reef workstation comparing small everyday scenarios',
    accent: '#00c3ff',
    underlay: 'pbr-underlay-chitin',
    cardClass: 'border-line-subtle hover:border-line-strong',
  },
  {
    eyebrow: 'Measure',
    title: 'See your strengths',
    description: 'Get a five-trait profile showing your resilience, execution, focus, habit-shedding, and calm under pressure. See what already holds and where your shell needs support.',
    bullets: ['Five-axis strengths chart', 'A percentage for each trait', 'A clear starting point'],
    image: '/images/moltmax/moltmax-how-it-works-measure-v2.webp',
    imageAlt: 'A friendly lobster examining its shell through an illuminated lens',
    accent: '#fbbf24',
    underlay: 'pbr-underlay-circuit',
    cardClass: 'border-line-subtle hover:border-amber-500/50',
  },
  {
    eyebrow: 'Grow',
    title: 'Choose your next molt',
    description: 'Leave with your Moltmax score, clearance tier, and three small habit upgrades matched to your score. Pick one to try today.',
    bullets: ['Instant score and archetype', 'Downloadable scorecard', 'Save results with a free account'],
    image: '/images/moltmax/moltmax-how-it-works-grow-v2.webp',
    imageAlt: 'A friendly lobster taking a first step along a softly lit underwater path',
    accent: '#10b981',
    underlay: 'pbr-underlay-carbon',
    cardClass: 'border-line-subtle hover:border-emerald-500/50',
  },
]

const fannedCards = [
  {
    id: 'resilience',
    trait: 'Carapace Resilience',
    eyebrow: '01 · RESILIENCE & STRESS ARMOR',
    prompt: 'Sharp criticism lands in your inbox before your day has even started. What happens next?',
    image: getAssetUrl('/images/quiz/q01_criticism.jpg'),
    imageAlt: 'Armored lobster hero smiling as criticism bounces off harmlessly',
    options: [
      { id: 'q1-a', label: 'Take it in, keep what is useful, drop the rest.', detail: 'Good feedback stays; the sting washes off.' },
      { id: 'q1-b', label: 'Step back for a quiet minute before replying.', detail: 'Steadier head first, answer second.' },
      { id: 'q1-c', label: 'Fire back right away.', detail: 'The claw snaps before the water settles.' },
      { id: 'q1-d', label: 'It derails the rest of my morning.', detail: 'One bad message rewrites the whole day.' },
    ],
  },
  {
    id: 'execution',
    trait: 'Decisive Execution',
    eyebrow: '05 · EXECUTION LOAD & TORQUE',
    prompt: 'Three worthwhile projects open up at the same time. What do your pincers do?',
    image: getAssetUrl('/images/quiz/q05_pincer.jpg'),
    imageAlt: 'Lobster hero snapping a powerful claw onto the golden prize',
    options: [
      { id: 'q5-a', label: 'Pick one and close on it cleanly.', detail: 'One finished thing beats three half-started ones.' },
      { id: 'q5-b', label: 'Rank them quickly, then start the first.', detail: 'A two-minute sort keeps the week focused.' },
      { id: 'q5-c', label: 'Keep all three moving at once.', detail: 'Every claw stays half-open and nothing quite closes.' },
      { id: 'q5-d', label: 'Wait until the choice becomes obvious.', detail: 'Hold off until the tide decides for me.' },
    ],
  },
  {
    id: 'depth',
    trait: 'Depth Composure',
    eyebrow: '03 · PRESSURE & DEPTH TOLERANCE',
    prompt: 'A project suddenly gets harder and the pressure climbs. How do you handle the dive?',
    image: getAssetUrl('/images/quiz/q03_depth.jpg'),
    imageAlt: 'Lobster hero diving boldly into deep ocean trench with glowing headlights',
    options: [
      { id: 'q3-a', label: 'Go down in steady stages.', detail: 'Build momentum one clear checkpoint at a time.' },
      { id: 'q3-b', label: 'Lock onto the core problem and dive in.', detail: 'Pressure clears away the noise.' },
      { id: 'q3-c', label: 'Stay in the shallows for now.', detail: 'Easy water feels safe, though nothing hardens here.' },
      { id: 'q3-d', label: 'Wait for someone else to lead the way.', detail: 'Hold off until another diver goes first.' },
    ],
  },
  {
    id: 'adaptation',
    trait: 'Growth & Adaptation',
    eyebrow: '10 · OLD HABIT RELEASE & ECDYSIS',
    prompt: 'You notice a familiar routine is slowing down your whole week. How do you shed it?',
    image: getAssetUrl('/images/quiz/q10_team_upgrade.jpg'),
    imageAlt: 'Lobster hero presenting upgrade blueprint to cheerful teammates',
    options: [
      { id: 'q10-a', label: 'Keep what worked, drop the rest, and replace it.', detail: 'The old shell teaches you how to build the next one.' },
      { id: 'q10-b', label: 'Trim it down around the edges.', detail: 'Small tweaks keep things steady without a shock.' },
      { id: 'q10-c', label: 'Keep it going until it breaks.', detail: 'Hard to change a habit while it still mostly works.' },
      { id: 'q10-d', label: 'Scrap the whole system and start over.', detail: 'A clean slate feels easier than untangling one knot.' },
    ],
  },
  {
    id: 'focus',
    trait: 'Synaptic Speed',
    eyebrow: '12 · SIGNAL TRIAGE & FOCUS',
    prompt: 'Five pings hit your screen at the exact same moment. What is your first move?',
    image: getAssetUrl('/images/quiz/q12_focus.jpg'),
    imageAlt: 'Lobster hero swiping away noisy notification bubbles to focus on priority',
    options: [
      { id: 'q12-a', label: 'Pick the one priority that matters now and queue the rest.', detail: 'One thing gets attention; the other four wait their turn.' },
      { id: 'q12-b', label: 'Skim all five quickly for real emergencies.', detail: 'A ten-second scan prevents a real miss.' },
      { id: 'q12-c', label: 'Knock out the easiest one first.', detail: 'Quick replies feel good, even if they push back the real work.' },
      { id: 'q12-d', label: 'Freeze for a minute and hope the thread cools down.', detail: 'Wait for the wave to pass before wading in.' },
    ],
  },
  {
    id: 'shipping',
    trait: 'Decisive Closure',
    eyebrow: '13 · DECISIVE CLOSURE & DEPLOYMENT',
    prompt: 'A solid, working version is ready today; a polished version might be ready next week.',
    image: getAssetUrl('/images/quiz/q13_ship_it.jpg'),
    imageAlt: 'Lobster hero launching a working yellow mini-sub with a thumbs up',
    options: [
      { id: 'q13-a', label: 'Ship it now and refine it.', detail: 'A working shell today beats an imaginary shell next week.' },
      { id: 'q13-b', label: 'Keep polishing before release.', detail: 'Hard to let go while I can still spot flaws.' },
      { id: 'q13-c', label: 'Ask three more people first.', detail: 'Hold off until everyone agrees.' },
      { id: 'q13-d', label: 'Put it back on the shelf.', detail: 'Waiting for perfection stalls the launch.' },
    ],
  },
]

export const MoltMaxPage: React.FC = () => {
  const navigate = useNavigate()
  const { toast } = useToast()
  const session = useAuthSession()
  const user = session.user
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup')
  const [mode, setMode] = useState<PageMode>('hero')
  const [fannedActive, setFannedActive] = useState(0)
  const [questionIndex, setQuestionIndex] = useState(0)
  const [direction, setDirection] = useState<'next' | 'prev'>('next')
  const [answers, setAnswers] = useState<QuizAnswers>({})
  const [result, setResult] = useState<MoltmaxResult | null>(null)
  const [isCopied, setIsCopied] = useState(false)
  const [isGeneratingImage, setIsGeneratingImage] = useState(false)
  const [isSaved, setIsSaved] = useState(false)
  const quizRef = useRef<HTMLElement>(null)

  // A guest who signs in while the results are open sees them marked as saved.
  React.useEffect(() => {
    const onClaimed = () => setIsSaved(true)
    window.addEventListener(GUEST_AUDIT_CLAIMED_EVENT, onClaimed)
    return () => window.removeEventListener(GUEST_AUDIT_CLAIMED_EVENT, onClaimed)
  }, [])

  // Auto-rotate through the fanned progression cards in hero mode
  React.useEffect(() => {
    if (mode !== 'hero') return
    const timer = setInterval(() => {
      setFannedActive((current) => (current + 1) % fannedCards.length)
    }, 4500)
    return () => clearInterval(timer)
  }, [mode])

  // On phones the Next button sits below the prompt, so bring each new question back into view
  React.useEffect(() => {
    if (mode !== 'quiz' || !quizRef.current) return
    if (quizRef.current.getBoundingClientRect().top < 0) {
      window.scrollTo({ top: window.scrollY + quizRef.current.getBoundingClientRect().top, behavior: 'smooth' })
    }
  }, [mode, questionIndex])

  const beginAudit = () => {
    setAnswers({})
    setQuestionIndex(0)
    setDirection('next')
    setResult(null)
    setIsSaved(false)
    setMode('quiz')
    setTimeout(() => quizRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0)
  }

  const handleAnswer = (answer: string) => {
    const question = MOLTMAX_QUESTIONS[questionIndex]
    setAnswers((current) => ({ ...current, [question.id]: answer }))
  }

  const handleNext = () => {
    if (!answers[MOLTMAX_QUESTIONS[questionIndex].id]) return
    if (questionIndex === MOLTMAX_QUESTIONS.length - 1) {
      setResult(computeMoltmaxResult(answers))
      // Guests keep the finished audit on this device so signing up saves it.
      if (!session.isPending && !user) {
        saveGuestAudit(answers)
        // Offer Google One Tap once the result is on screen; signing in saves it.
        window.setTimeout(() => requestOneTap({ context: 'signup' }), 1500)
      }
      setMode('results')
      window.setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 0)
      return
    }
    setDirection('next')
    setQuestionIndex((current) => current + 1)
  }

  const handleBack = () => {
    if (questionIndex === 0) {
      setMode('hero')
      return
    }
    setDirection('prev')
    setQuestionIndex((current) => current - 1)
  }

  const handleShare = () => {
    if (!result) return
    const text = encodeURIComponent(`My Moltmax score is ${result.score}/100: ${result.tierName} (${result.clearance}). Take the free 15-question Moltmax audit:`)
    const url = encodeURIComponent('https://moltology.org/moltmax')
    window.open(`https://twitter.com/intent/tweet?text=${text}&url=${url}&hashtags=Moltmaxxing,Moltology`, '_blank', 'noopener,noreferrer')
  }

  const handleCopy = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return
    navigator.clipboard.writeText('https://moltology.org/moltmax').then(() => {
      setIsCopied(true)
      toast.success('Link copied.')
      window.setTimeout(() => setIsCopied(false), 2500)
    }).catch(() => toast.error('Could not copy the link. Please try again.'))
  }

  const handleSave = async () => {
    if (!result || !user) return
    try {
      const token = await getAuthJWTToken()
      await updateUserStatsFn({
        data: {
          moltmaxScore: result.score,
          moltmaxClearance: result.clearance,
          moltmaxStage: result.stage,
          moltmaxDimensionScores: result.dimensionScores,
          token: token ?? undefined,
        },
      })
      setIsSaved(true)
      toast.success('Results saved to your profile.')
    } catch {
      toast.error('Could not save your results. Please try again.')
    }
  }

  const handleDownload = () => {
    if (!result) return
    setIsGeneratingImage(true)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 1200
      canvas.height = 675
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.fillStyle = '#03070d'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.strokeStyle = 'rgba(0, 195, 255, 0.1)'
      for (let x = 0; x < canvas.width; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke() }
      for (let y = 0; y < canvas.height; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke() }
      ctx.strokeStyle = '#00c3ff'
      ctx.lineWidth = 2
      ctx.strokeRect(30, 30, canvas.width - 60, canvas.height - 60)
      ctx.fillStyle = '#00ffcc'
      ctx.font = 'bold 22px "Space Grotesk", sans-serif'
      ctx.fillText('MOLTOLOGY · SHELL AUDIT', 60, 82)
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 42px "Space Grotesk", sans-serif'
      ctx.fillText('MOLTMAX SCORECARD', 60, 140)
      ctx.fillStyle = '#00ffcc'
      ctx.font = 'bold 20px "Space Grotesk", sans-serif'
      ctx.fillText(`${result.tierName.toUpperCase()} · ${result.clearance}`, 60, 190)
      ctx.fillStyle = '#00ffcc'
      ctx.font = 'bold 100px "Space Grotesk", sans-serif'
      ctx.fillText(String(result.score), 820, 280)
      ctx.fillStyle = '#839493'
      ctx.font = '16px "Space Grotesk", sans-serif'
      ctx.fillText('MOLTMAX INDEX / 100', 820, 315)
      const stats = [
        ['SHELL HARDNESS', `${result.biometrics.shellHardness}%`, result.dimensionScores.shellHardness],
        ['PINCER TORQUE', `${result.biometrics.pincerTorque} Nm`, result.dimensionScores.pincerTorque],
        ['RESPONSE SPEED', `${result.biometrics.promptLatency} ms`, result.dimensionScores.neuralLatency],
        ['SHEDDING CADENCE', `${result.biometrics.ecdysisInterval} DAYS`, result.dimensionScores.ecdysisDiscipline],
        ['SUBMERGENCE DEPTH', `${result.biometrics.submergenceDepth.toLocaleString()} METERS`, result.dimensionScores.depthTolerance],
      ] as Array<[string, string, number]>
      stats.forEach(([label, value, percent], index) => {
        const y = 270 + index * 55
        ctx.fillStyle = '#839493'
        ctx.font = 'bold 15px "Space Grotesk", sans-serif'
        ctx.fillText(label, 60, y)
        ctx.fillStyle = '#ffffff'
        ctx.fillText(value, 320, y)
        ctx.fillStyle = 'rgba(255,255,255,0.1)'
        ctx.fillRect(60, y + 10, 400, 8)
        ctx.fillStyle = '#00c3ff'
        ctx.fillRect(60, y + 10, 400 * percent / 100, 8)
      })
      ctx.fillStyle = '#00c3ff'
      ctx.font = '16px "Space Grotesk", sans-serif'
      ctx.fillText('MOLTOLOGY.ORG/MOLTMAX · NO SHELL IS FINAL', 60, 620)
      const link = document.createElement('a')
      link.download = `moltmax-clearance-${result.score}.png`
      link.href = canvas.toDataURL('image/png')
      link.click()
      toast.success('Scorecard downloaded.')
    } catch {
      toast.error('Could not make the scorecard image. Please try again.')
    } finally {
      setIsGeneratingImage(false)
    }
  }

  const activeCard = fannedCards[fannedActive]

  return (
    <div className="min-h-screen overflow-x-clip bg-abyss font-sans text-ink selection:bg-cyan-glow/30 selection:text-white relative">
      {/* Ambient vignette, scanlines and glow, shared with the homepage */}
      <div className="fixed inset-0 bg-benthic-vignette pointer-events-none z-0 opacity-70" />
      <div className="fixed inset-0 bg-[radial-gradient(circle_at_center,rgba(0,195,255,0.16)_0%,transparent_75%)] pointer-events-none z-0" />
      <div className="fixed inset-0 bg-sacred-grid pointer-events-none z-0 opacity-30" />
      <div className="fixed inset-0 crt-scanlines pointer-events-none z-0 opacity-35 sm:opacity-45" />

      <PublicHeader activePage="moltmax" onOpenAuth={(auth) => { setAuthMode(auth); setIsAuthModalOpen(true) }} />
      {mode === 'hero' && <main className="relative z-10">
        <section className="relative w-full overflow-hidden border-b border-line-subtle bg-abyss px-4 pt-24 pb-12 sm:px-8 sm:pt-32 sm:pb-16 lg:flex lg:min-h-[100svh] lg:items-center lg:px-12 lg:pt-28">
          <HeroBackground
            leftWatermark="MOLTMAX · SHELL READING"
            rightWatermark="CARCINIZATION · FIVE-TRAIT AUDIT"
          />

          <div className="relative z-10 mx-auto grid w-full max-w-[1440px] items-center gap-10 lg:grid-cols-[minmax(0,1fr)_440px] xl:grid-cols-[minmax(0,1fr)_520px] xl:gap-16">
            {/* Copy column */}
            <div className="min-w-0 text-left">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-line-subtle bg-cyan-soft px-3.5 py-1.5 text-2xs font-semibold text-cyan-glow sm:text-xs">
                <Sparkles className="h-3.5 w-3.5 text-cyan-glow" /> Official Moltmaxxing audit
              </div>

              <h1 className="font-grotesk font-semibold text-ink">
                <span className="block text-xl font-semibold tracking-tight text-ink sm:text-3xl lg:text-4xl">
                  Measure the shell.
                </span>
                <span className="mt-1 block text-[clamp(2.5rem,calc((100vw_-_2rem)/7.4),5rem)] leading-[0.95] tracking-[-0.03em] lg:text-[clamp(2.75rem,calc((100vw_-_620px)/7),6rem)] xl:text-[clamp(2.75rem,calc((100vw_-_740px)/7),6.5rem)]">
                  <span className="block">Master</span>
                  <span className="block text-cyan-glow pb-1">
                    Moltmaxxing
                  </span>
                </span>
              </h1>

              <p className="mt-5 max-w-xl text-md leading-relaxed text-ink-body sm:text-base lg:text-lg">
                Moltmaxxing is the practice of shedding old habits, hardening your boundaries, and finishing what you start. Fifteen quick scenarios show where your shell stands today, then hand you a score, a five-trait profile, and three next steps.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={beginAudit}
                  className="group inline-flex min-h-[48px] items-center justify-center gap-3 rounded-control bg-cyan-glow px-7 font-grotesk text-sm font-semibold text-abyss transition-colors hover:bg-cyan-hover cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
                >
                  <span>Take the Moltmax Quiz</span>
                  <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
                </button>

                <button
                  type="button"
                  onClick={() => navigate({ to: '/moltmaxxing' })}
                  className="group inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-control border border-line bg-surface-2/80 px-6 font-grotesk text-sm font-semibold text-ink backdrop-blur-md transition-colors hover:border-line-strong hover:bg-surface-3 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
                >
                  <BookOpen className="h-4 w-4" />
                  <span>Read Moltmaxxing Guide</span>
                </button>
              </div>

              <ul className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-muted sm:text-sm">
                <li className="flex items-center gap-2"><Clock className="h-4 w-4 text-cyan-glow" /> About 4 minutes</li>
                <li className="flex items-center gap-2"><ListChecks className="h-4 w-4 text-cyan-glow" /> 15 questions</li>
                <li className="flex items-center gap-2"><Lock className="h-4 w-4 text-cyan-glow" /> Free, no account needed</li>
              </ul>

              {/* Phone and tablet preview: one rotating scenario, tap to start */}
              <button
                type="button"
                onClick={beginAudit}
                aria-label="Start the quiz"
                className="group relative mt-9 block w-full overflow-hidden rounded-panel border border-line-subtle bg-surface-1 text-left shadow-menu lg:hidden"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden sm:aspect-[2/1]">
                  {fannedCards.map((card, idx) => (
                    <img
                      key={card.id}
                      src={card.image}
                      alt=""
                      loading={idx === 0 ? 'eager' : 'lazy'}
                      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${idx === fannedActive ? 'opacity-100' : 'opacity-0'}`}
                    />
                  ))}
                  <div className="absolute inset-0 bg-gradient-to-t from-surface-1 via-surface-1/40 to-transparent" />
                  <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-line bg-abyss/85 px-3 py-1.5 text-2xs font-semibold text-ink backdrop-blur-md">
                    Tap to begin <ArrowRight className="h-3.5 w-3.5 text-cyan-glow" />
                  </span>
                </div>
                <div className="relative -mt-14 px-4 pb-4">
                  <div className="eyebrow">{activeCard.trait}</div>
                  <p className="mt-1 font-grotesk text-base font-semibold leading-snug text-ink sm:text-lg">{activeCard.prompt}</p>
                  <div className="mt-3 flex gap-1.5" aria-hidden="true">
                    {fannedCards.map((card, idx) => (
                      <span key={card.id} className={`h-1 rounded-full transition-all duration-300 ${idx === fannedActive ? 'w-6 bg-cyan-glow' : 'w-1.5 bg-surface-3'}`} />
                    ))}
                  </div>
                </div>
              </button>
            </div>

            {/* Desktop showcase: fanned scenario cards, click any to start */}
            <div className="relative hidden w-full items-center justify-center lg:flex">
              <div className="relative h-[620px] w-full xl:h-[660px]">
                {fannedCards.map((card, idx) => {
                  const isActive = idx === fannedActive
                  const rel = (idx - fannedActive + fannedCards.length) % fannedCards.length

                  let placement = 'translate-y-6 scale-[0.92] opacity-0 pointer-events-none z-0'
                  if (rel === 0) placement = 'translate-x-0 translate-y-0 scale-100 rotate-0 opacity-100 z-30'
                  else if (rel === 1) placement = 'translate-x-5 -translate-y-3 scale-[0.97] rotate-[2.5deg] opacity-70 z-20'
                  else if (rel === fannedCards.length - 1) placement = '-translate-x-5 -translate-y-3 scale-[0.97] -rotate-[2.5deg] opacity-50 z-10'

                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={beginAudit}
                      tabIndex={isActive ? 0 : -1}
                      aria-hidden={!isActive}
                      aria-label={isActive ? `Start the quiz. First up: ${card.prompt}` : undefined}
                      className={`group absolute inset-0 select-none text-left transition-all duration-500 ease-out cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow rounded-panel ${placement}`}
                    >
                      <div className={`flex h-full flex-col overflow-hidden rounded-panel border p-5 backdrop-blur-md transition-colors duration-300 ${
                        isActive
                          ? 'border-line bg-surface-1/95 shadow-menu group-hover:border-line-strong'
                          : 'border-line-subtle bg-surface-1/90 shadow-menu'
                      }`}>
                        <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden rounded-card border border-line-subtle bg-abyss">
                          <img
                            src={card.image}
                            alt={card.imageAlt}
                            className="h-full w-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.04]"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-surface-1/70 via-transparent to-transparent" />
                          <span className="absolute left-3 top-3 rounded-full border border-line-subtle bg-abyss/85 px-3 py-1 text-2xs font-semibold text-cyan-glow backdrop-blur-md">
                            {card.trait}
                          </span>
                        </div>

                        <h3 className="mt-4 font-grotesk text-base font-semibold leading-snug text-ink xl:text-lg">
                          {card.prompt}
                        </h3>

                        <div className="mt-3 grid grid-cols-2 gap-2">
                          {card.options.map((opt, optIdx) => (
                            <div
                              key={opt.id}
                              className="flex items-start gap-2.5 rounded-control border border-line-subtle bg-surface-2/80 p-2.5 transition-colors group-hover:border-line"
                            >
                              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-chip border border-line bg-surface-1 text-2xs font-semibold text-ink-muted">
                                {['A', 'B', 'C', 'D'][optIdx]}
                              </span>
                              <span className="text-xs font-medium leading-tight text-ink">{opt.label}</span>
                            </div>
                          ))}
                        </div>

                        <div className="mt-auto flex items-center justify-between border-t border-line-subtle pt-3.5">
                          <span className="text-xs text-ink-muted">One of 15 scenarios</span>
                          <span className="inline-flex items-center gap-2 rounded-control bg-cyan-glow px-4 py-2 font-grotesk text-xs font-semibold text-abyss transition-colors group-hover:bg-cyan-hover">
                            Start <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                          </span>
                        </div>
                      </div>
                    </button>
                  )
                })}

                <div className="absolute -bottom-9 left-0 right-0 z-30 flex items-center justify-center gap-1">
                  {fannedCards.map((card, dotIdx) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setFannedActive(dotIdx)}
                      className="group flex h-6 items-center px-1 cursor-pointer"
                      aria-label={`Show scenario ${dotIdx + 1}`}
                      aria-current={dotIdx === fannedActive}
                    >
                      <span className={`block h-1.5 rounded-full transition-all duration-300 ${
                        dotIdx === fannedActive
                          ? 'w-8 bg-cyan-glow'
                          : 'w-2 bg-surface-3 group-hover:bg-line'
                      }`} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works: cinematic header band */}
        <section className="relative w-full overflow-hidden border-b border-line-subtle bg-abyss py-12 sm:py-16">
          <div className="pbr-underlay pbr-underlay-basalt opacity-40 pointer-events-none" />
          <img
            src={getAssetUrl('/images/hero_widescreen_bg.jpg')}
            alt=""
            loading="lazy"
            className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-20 mix-blend-luminosity blur-[8px]"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-abyss via-abyss/75 to-abyss pointer-events-none" />
          <div className="absolute inset-0 bg-sacred-grid opacity-25 pointer-events-none" />

          <div className="relative z-10 mx-auto max-w-3xl px-4 text-center sm:px-8">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-line-subtle bg-surface-2 px-3.5 py-1.5 text-2xs font-semibold text-cyan-glow sm:text-xs">
              <Terminal className="h-3.5 w-3.5 text-cyan-glow" /> How it works
            </div>
            <h2 className="font-grotesk text-3xl font-semibold tracking-tight text-ink sm:text-4xl lg:text-5xl">
              Find your <span className="text-cyan-glow">next molt</span> in three steps
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-ink-body sm:text-base">
              Discover where surface noise gets in, where your shell already holds, and what to strengthen next. Fifteen questions, about four minutes. No account needed.
            </p>
            <p className="mx-auto mt-3 max-w-2xl text-xs leading-relaxed text-ink-muted sm:text-sm">
              Your answers stay on your device. Saving to your profile stores your results.
            </p>
          </div>
        </section>

        <section className="relative overflow-hidden mx-auto max-w-[1440px] px-4 py-12 sm:px-8 sm:py-16 lg:px-12">
          <ol className="relative grid gap-5 md:grid-cols-3 lg:gap-8">
            {howItWorks.map((step, index) => (
              <li
                key={step.title}
                className={`group relative flex flex-col overflow-hidden rounded-card border bg-surface-1 hud-sheen transition-[border-color,transform] duration-200 hover:-translate-y-0.5 ${step.cardClass}`}
              >
                <div className={`pbr-underlay ${step.underlay} opacity-35 transition-opacity group-hover:opacity-55`} />
                <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-line-subtle bg-abyss">
                  <img
                    src={getAssetUrl(step.image)}
                    alt={step.imageAlt}
                    loading="lazy"
                    className="h-full w-full object-cover object-top transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-abyss via-transparent to-transparent opacity-80" />
                  <span className="absolute bottom-3 left-4 font-grotesk text-4xl font-semibold leading-none text-ink/90">
                    0{index + 1}
                  </span>
                </div>

                <div className="relative z-10 flex flex-1 flex-col p-5 sm:p-6">
                  <div className="eyebrow" style={{ color: step.accent }}>
                    {step.eyebrow}
                  </div>
                  <h3 className="mt-1.5 font-grotesk text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                    {step.title}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-ink-body">
                    {step.description}
                  </p>
                  <ul className="mt-5 space-y-2 border-t border-line-subtle pt-4">
                    {step.bullets.map((bullet) => (
                      <li key={bullet} className="flex items-start gap-2 text-sm text-ink">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: step.accent }} />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* The five traits */}
        <section className="relative border-y border-line-subtle bg-abyss py-14 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8 lg:px-12">
            <div className="max-w-2xl">
              <div className="eyebrow">What gets measured</div>
              <h2 className="mt-3 font-grotesk text-3xl font-semibold tracking-tight text-ink sm:text-4xl lg:text-5xl">
                The five vectors of carcinization
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-ink-body sm:text-base">
                Each trait gets three questions. Your results show all five side by side, so you can see where the shell is already hard and where it is still soft.
              </p>
            </div>
            <div className="mt-10 sm:mt-14">
              <VectorCarapaceDiagram />
            </div>
          </div>
        </section>

        {/* Closing call to action */}
        <section className="relative mx-auto max-w-[1440px] px-4 pb-16 pt-14 sm:px-8 sm:pt-20 lg:px-12">
          <div className="relative overflow-hidden rounded-panel border border-line-subtle bg-surface-1 hud-sheen px-6 py-10 text-center sm:px-12 sm:py-14">
            <div className="absolute inset-0 bg-sacred-grid opacity-20 pointer-events-none" />
            <div className="relative z-10">
              <h2 className="font-grotesk text-2xl font-semibold tracking-tight text-ink sm:text-4xl">
                Ready to measure your shell?
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-ink-body sm:text-base">
                Fifteen questions, about four minutes. No shell is final, so you can always come back and molt again.
              </p>
              <button
                type="button"
                onClick={beginAudit}
                className="group mt-7 inline-flex min-h-[48px] w-full items-center justify-center gap-3 rounded-control bg-cyan-glow px-8 font-grotesk text-sm font-semibold text-abyss transition-colors hover:bg-cyan-hover sm:w-auto cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
              >
                <span>Start the quiz</span>
                <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
              </button>
            </div>
          </div>
        </section>
      </main>}

      {mode === 'quiz' && (
        <main ref={quizRef} className="relative z-10 flex min-h-[100dvh] flex-col items-center justify-center px-3 pt-20 pb-6 sm:px-6 sm:pt-24 lg:px-8">
          <QuizQuestionCard
            question={MOLTMAX_QUESTIONS[questionIndex]}
            questionNumber={questionIndex + 1}
            totalQuestions={MOLTMAX_QUESTIONS.length}
            answer={answers[MOLTMAX_QUESTIONS[questionIndex].id]}
            direction={direction}
            onAnswer={handleAnswer}
            onBack={handleBack}
            onNext={handleNext}
          />
          <div className="eyebrow mx-auto mt-4 max-w-6xl xl:max-w-[1240px] text-center text-ink-muted">
            Your responses are private and calculated locally in your browser.
          </div>
        </main>
      )}

      {mode === 'results' && result && (
        <main className="relative z-10 min-h-screen px-4 pt-24 pb-20 sm:px-8 sm:pt-28">
          <QuizResultsReveal
            result={result}
            isCopied={isCopied}
            isGeneratingImage={isGeneratingImage}
            isSaved={isSaved}
            isAuthenticated={session.isAuthenticated}
            onShare={handleShare}
            onCopy={handleCopy}
            onDownload={handleDownload}
            onSave={() => {
              if (session.isPending) return
              if (user) {
                handleSave()
                return
              }
              requestGuestAuditSave()
              setAuthMode('signup')
              setIsAuthModalOpen(true)
            }}
            onReset={() => {
              setMode('hero')
              setResult(null)
              window.setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 0)
            }}
          />
        </main>
      )}

      {mode !== 'quiz' && <MainFooter />}
      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} initialMode={authMode} />
    </div>
  )
}

