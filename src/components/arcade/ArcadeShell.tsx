import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { createPortal } from 'react-dom'
import { Maximize, Pause, Play, RotateCcw, Shell, Trophy, UserPlus, Volume2, VolumeX, X } from 'lucide-react'
import { HudButton } from '@/components/ui/HudButton'
import { HUDSpinner } from '@/components/ui/HUDSpinner'
import { PendingBar } from '@/components/ui/PendingBar'
import { AuthModal } from '@/components/AuthModal'
import { ARCADE_GAMES, ARCADE_XP_PER_RUN, type ArcadeGame, type ArcadeGameId } from '@/lib/arcade'
import { finishArcadeRunFn, startArcadeRunFn, type ArcadeRunResult } from '@/lib/server/api'
import { authToken } from '@/lib/query/account'
import { isArcadeMuted, setArcadeMuted, subscribeArcadeMuted, unlockArcadeSound } from '@/lib/arcade/sound'
import { cn } from '@/lib/utils'
import { useArcadeBoard } from './ArcadeBoard'
import type { ArcadeHud } from './arcade-hud'

/**
 * What every arcade game shares: asking the server for a run, saving the score (members) or the
 * guest's best (this browser), and the full-screen frame with the score, close X, pause and
 * results card. The game loop itself is useArcadeGame.ts; a game brings its sim, scene and controls.
 */

/** `resuming` is the short count back in after a pause. */
export type ArcadeScreen = 'loading' | 'ready' | 'playing' | 'paused' | 'resuming' | 'over'

/** After a crash, how long before the results show. */
export const RESULTS_DELAY_MS = 700
/** After a crash, how long before a press starts the next run: long enough to see the score first. */
export const REPLAY_DELAY_MS = 1250
/** The count back in after a pause: how many beats, and how long each lasts. */
export const RESUME_BEATS = 3
export const RESUME_BEAT_MS = 380

export interface ArcadeOutcome {
  score: number
  best: number
  isBest: boolean
  result: ArcadeRunResult | null
  /** Still waiting for the server; the score shows meanwhile. */
  saving: boolean
  /** The score could not be saved (network, or the run was not recorded). */
  unsaved: boolean
}

export const randomSeed = () => Math.floor(Math.random() * 0x7fffffff)

const guestBestKey = (game: ArcadeGameId) => `moltology:arcade:${game}:best`

function readGuestBest(game: ArcadeGameId): number {
  try {
    return Number(window.localStorage.getItem(guestBestKey(game))) || 0
  } catch {
    return 0
  }
}

function writeGuestBest(game: ArcadeGameId, score: number) {
  try {
    window.localStorage.setItem(guestBestKey(game), String(score))
  } catch {
    // Storage blocked: the best lasts for this visit only.
  }
}

interface ArcadeRun {
  runId: string | null
  pending: Promise<void> | null
}

/**
 * A game's runs: `requestTicket` before each run (the seed arrives through `onSeed` if the run has
 * not started yet), `finish` once it ends. Guests keep their best in this browser.
 */
export function useArcadeRuns(
  game: ArcadeGameId,
  opts: { userId: string | null; isGuest: boolean; onSeed: (seed: number) => void; onFinished?: () => void },
) {
  const queryClient = useQueryClient()
  const runRef = useRef<ArcadeRun>({ runId: null, pending: null })
  /** Null until known, so nobody is shown a best of 0 they have already beaten. */
  const [best, setBest] = useState<number | null>(null)
  const [outcome, setOutcome] = useState<ArcadeOutcome | null>(null)
  const optsRef = useRef(opts)
  optsRef.current = opts
  const bestRef = useRef<number | null>(null)
  bestRef.current = best
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const raiseBest = useCallback((next: number) => {
    if (mountedRef.current) setBest((was) => Math.max(was ?? 0, next))
  }, [])

  // A member's best comes with the all-time board (already loaded if they came from the arcade page).
  const board = useArcadeBoard(game, 'all', opts.userId, Boolean(opts.userId))
  useEffect(() => {
    if (opts.isGuest) raiseBest(readGuestBest(game))
    else if (board.data) raiseBest(board.data.viewerBest ?? 0)
    else if (board.isError) raiseBest(0)
  }, [opts.isGuest, game, board.data, board.isError, raiseBest])

  /** Resolves once the server has answered, either way. */
  const requestTicket = useCallback((): Promise<void> => {
    // Each run keeps its own ticket, so a score still being saved can never land on the next run.
    const run: ArcadeRun = { runId: null, pending: null }
    runRef.current = run
    run.pending = (async () => {
      try {
        const ticket = await startArcadeRunFn({ data: { game, token: await authToken() } })
        run.runId = ticket.runId
        if (runRef.current === run && mountedRef.current) optsRef.current.onSeed(ticket.seed)
      } catch {
        run.runId = null
      }
    })()
    return run.pending
  }, [game])

  /** Save a finished run and show its results; `isCancelled()` turns true once the player has moved on. */
  const finish = useCallback(
    async (final: number, isCancelled: () => boolean) => {
      const run = runRef.current
      const prevBest = bestRef.current ?? 0
      const beaten = final > prevBest && final > 0
      const show = (next: ArcadeOutcome) => {
        if (!isCancelled()) setOutcome(next)
      }
      // Let the crash play out before the results cover it. Saving starts at once.
      const shown = new Promise<void>((resolve) => setTimeout(resolve, RESULTS_DELAY_MS))
      if (!optsRef.current.userId) {
        const prior = readGuestBest(game)
        if (final > prior) writeGuestBest(game, final)
        await shown
        raiseBest(Math.max(prior, final))
        show({ score: final, best: Math.max(prior, final), isBest: final > prior && final > 0, result: null, saving: false, unsaved: false })
        return
      }
      const guess: ArcadeOutcome = { score: final, best: Math.max(prevBest, final), isBest: beaten, result: null, saving: true, unsaved: false }
      const saved = (async (): Promise<ArcadeOutcome> => {
        await run.pending
        if (!run.runId) return { ...guess, isBest: false, saving: false, unsaved: true }
        try {
          const result = await finishArcadeRunFn({ data: { game, runId: run.runId, score: final, token: await authToken() } })
          const nextBest = Math.max(result.previousBest, result.saved ? final : 0)
          raiseBest(nextBest)
          void queryClient.invalidateQueries({ queryKey: ['arcade', game] })
          optsRef.current.onFinished?.()
          return { score: final, best: nextBest, isBest: result.isBest, result, saving: false, unsaved: !result.saved }
        } catch {
          return { ...guess, isBest: false, saving: false, unsaved: true }
        }
      })()
      await shown
      show(guess)
      show(await saved)
    },
    [game, queryClient, raiseBest],
  )

  return { best, outcome, setOutcome, requestTicket, finish }
}

/**
 * Pausing: a run in progress pauses when the tab is hidden or the window loses focus, and Escape
 * or P pause and carry on. (A tap, click or the game's own keys also carry on.)
 */
export function usePauseWhenHidden(screenRef: React.MutableRefObject<ArcadeScreen>, setScreen: (s: ArcadeScreen) => void) {
  useEffect(() => {
    const pause = () => {
      if (screenRef.current === 'playing' || screenRef.current === 'resuming') setScreen('paused')
    }
    const onHide = () => {
      if (document.hidden) pause()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || keyBelongsToPage(event)) return
      if (event.key !== 'Escape' && event.key !== 'p' && event.key !== 'P') return
      if (screenRef.current === 'playing' || screenRef.current === 'resuming') {
        event.preventDefault()
        setScreen('paused')
      } else if (screenRef.current === 'paused') {
        event.preventDefault()
        setScreen('resuming')
      }
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('blur', pause)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('blur', pause)
      window.removeEventListener('keydown', onKey)
    }
  }, [screenRef, setScreen])
}

/** After a crash, how long the action holds still before the fall plays on (a beat to feel the hit). */
export const HIT_STOP_MS = 110

/**
 * Whether the game should leave a key alone: a browser shortcut, typing in a field, pressing a
 * focused button or link, or anything while the sign-up form is open over the game.
 */
export function keyBelongsToPage(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return true
  if (document.querySelector('[data-arcade-modal="open"]')) return true
  const target = event.target instanceof Element ? event.target : null
  if (!target) return false
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]') || (target.closest('button, a') && (event.key === 'Enter' || event.key === ' ')))
}

/** Keys by where they sit on the keyboard, so WASD works on every layout. */
export const JUMP_CODES = new Set(['Space', 'ArrowUp', 'KeyW', 'Enter', 'NumpadEnter'])
export const DOWN_CODES = new Set(['ArrowDown', 'KeyS'])
export const LEFT_CODES = new Set(['ArrowLeft', 'KeyA'])
export const RIGHT_CODES = new Set(['ArrowRight', 'KeyD'])

/** A touch screen, and whether it is held upright. Both false until known (and on the server). */
export function useTouchScreen(): { touch: boolean; portrait: boolean } {
  const [state, setState] = useState({ touch: false, portrait: false })
  useEffect(() => {
    const coarse = window.matchMedia('(pointer: coarse)')
    const check = () => setState({ touch: coarse.matches, portrait: window.innerWidth / window.innerHeight < 0.8 })
    check()
    window.addEventListener('resize', check)
    coarse.addEventListener('change', check)
    return () => {
      window.removeEventListener('resize', check)
      coarse.removeEventListener('change', check)
    }
  }, [])
  return state
}

/** Whether a pointer event landed on the frame's own buttons, links or dialogs. */
export function pointerOnControl(event: React.PointerEvent): boolean {
  return Boolean((event.target as HTMLElement).closest('button, a, [role="dialog"]'))
}

export interface ArcadeFrameProps {
  game: ArcadeGameId
  screen: ArcadeScreen
  hud: ArcadeHud
  /** The player's best, or null while it is still loading. */
  best: number | null
  outcome: ArcadeOutcome | null
  signedIn: boolean
  /** The player has no character of their own yet (a stand-in is playing). */
  standIn: boolean
  /** 3D support: null while checking, false when the browser has it off. */
  support: boolean | null
  canvasRef: React.RefObject<HTMLCanvasElement | null>
  /** Start the next run straight away. */
  onRestart: () => void
  onPause: () => void
  onResume: () => void
  /** The big call to action on the ready screen ("Tap to swim"), and the smaller hint under it. */
  readyAction: string
  readyHint: string
  /** Where the ready message sits: low (over open water in a swim game) or high (over the water above a runner's floor). */
  readyAt?: 'low' | 'high'
  /** An extra control on the ready screen (turning tilt on). */
  readyExtra?: React.ReactNode
  /** Raw pointer handlers on the play area (presses on the frame's own controls are filtered out). */
  onPointerDown?: (event: React.PointerEvent) => void
  onPointerUp?: (event: React.PointerEvent) => void
  onPointerMove?: (event: React.PointerEvent) => void
  /** Where the results card sits on a phone: low (default) or high, above a runner on the sand. */
  resultsAt?: 'low' | 'high'
  /** Width over height of the play field: on a wider screen, what lies past it fades to dark. */
  field: number
  /** Extra layers over the canvas and under the controls. */
  children?: React.ReactNode
}

const ROUND_BUTTON =
  'pointer-events-auto inline-flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-abyss/60 text-ink-body transition-colors hover:bg-surface-2 hover:text-ink active:bg-surface-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow'

const stillPreferred = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The live score with its swell on a milestone and the "New best" tag. Redraws alone. */
function ScoreReadout({ hud, unit, over }: { hud: ArcadeHud; unit?: string; over: boolean }) {
  const score = useSyncExternalStore(hud.subscribe, hud.score, () => 0)
  const scoreRef = useRef<HTMLSpanElement>(null)
  const tagRef = useRef<HTMLSpanElement>(null)

  useEffect(
    () =>
      hud.onMoment((moment) => {
        if (moment === 'milestone' && !stillPreferred()) {
          scoreRef.current?.animate(
            [{ transform: 'scale(1)' }, { transform: 'scale(1.24)', color: '#00c3ff', offset: 0.3 }, { transform: 'scale(1)' }],
            { duration: 460, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
          )
        }
        if (moment === 'best') {
          tagRef.current?.animate(
            stillPreferred()
              ? [{ opacity: 1 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }]
              : [
                  { opacity: 0, transform: 'translateY(-4px) scale(0.9)' },
                  { opacity: 1, transform: 'translateY(0) scale(1.08)', offset: 0.12 },
                  { opacity: 1, transform: 'translateY(0) scale(1)', offset: 0.85 },
                  { opacity: 0, transform: 'translateY(0) scale(1)' },
                ],
            { duration: 1800, easing: 'ease-out' },
          )
        }
      }),
    [hud],
  )

  return (
    <div
      className={cn(
        'pointer-events-none absolute left-1/2 top-[max(0.75rem,env(safe-area-inset-top))] flex -translate-x-1/2 max-sm:top-[calc(max(0.75rem,env(safe-area-inset-top))+3.25rem)] flex-col items-center gap-1',
        // On a phone the results card takes this spot, and shows the score itself.
        over && 'max-sm:hidden',
      )}
    >
      <span ref={scoreRef} className="rounded-full bg-abyss/60 px-4 py-1 font-grotesk text-2xl font-semibold text-ink tabular-nums" aria-live={unit ? 'off' : 'polite'}>
        {score}
        {unit && <span className="ml-0.5 text-base text-ink-muted">{unit}</span>}
      </span>
      <span ref={tagRef} className="rounded-full bg-abyss/70 px-2.5 py-0.5 text-xs font-medium text-amber-300 opacity-0">
        New best
      </span>
    </div>
  )
}

/** The white blink on a crash. */
function CrashFlash({ hud }: { hud: ArcadeHud }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(
    () =>
      hud.onMoment((moment) => {
        if (moment === 'crash' && !stillPreferred()) ref.current?.animate([{ opacity: 0.32 }, { opacity: 0 }], { duration: 300, easing: 'ease-out' })
      }),
    [hud],
  )
  return <div ref={ref} aria-hidden className="pointer-events-none absolute inset-0 bg-white opacity-0" />
}

/** Three quick beats before play carries on, so nobody comes back from a pause mid-crash. */
function CountIn() {
  const [left, setLeft] = useState(RESUME_BEATS)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const timer = setInterval(() => setLeft((n) => Math.max(1, n - 1)), RESUME_BEAT_MS)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!stillPreferred()) ref.current?.animate([{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 180, easing: 'ease-out' })
  }, [left])
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center" role="status" aria-label="Carrying on">
      <span ref={ref} className="flex h-20 w-20 items-center justify-center rounded-full bg-abyss/65 font-grotesk text-2xl font-semibold text-ink tabular-nums">
        {left}
      </span>
    </div>
  )
}

/** The score on the results card, counting up to where the run ended. */
function CountUp({ to }: { to: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || stillPreferred() || to < 2) return
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, now - start) / 520)
      el.textContent = String(Math.round(to * (1 - (1 - t) ** 3)))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      el.textContent = String(to)
    }
  }, [to])
  return <span ref={ref}>{to}</span>
}

function ResultsCard({ game, outcome, signedIn, at, onRestart, onSignUp }: { game: ArcadeGame; outcome: ArcadeOutcome; signedIn: boolean; at?: 'low' | 'high'; onRestart: () => void; onSignUp: () => void }) {
  const unit = game.unit ? ` ${game.unit}` : ''
  const xp = outcome.result?.xp ?? 0
  const cardRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (stillPreferred()) return
    cardRef.current?.animate([{ opacity: 0, transform: 'translateY(14px) scale(0.97)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' })
  }, [])
  const share = outcome.best > 0 ? Math.min(1, outcome.score / outcome.best) : 0

  return (
    // Low on a phone and to the right on wider screens, so the crash itself stays in view.
    <div
      className={cn(
        'absolute inset-0 flex justify-center bg-abyss/25 p-3 sm:items-center sm:justify-end sm:p-6 sm:pr-[max(1.5rem,7vw)]',
        at === 'high' ? 'items-start pt-[max(5rem,16%)] sm:pt-6' : 'items-end pb-[max(0.75rem,env(safe-area-inset-bottom))]',
      )}
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-label="Run over"
        className="max-h-full w-full max-w-xs overflow-y-auto rounded-card border border-line-subtle bg-surface-1 p-4 text-center shadow-menu sm:p-5"
      >
        <p className="eyebrow">Run over</p>
        <p className="mt-1 font-grotesk text-2xl font-semibold text-ink tabular-nums">
          <CountUp to={outcome.score} />
          {unit}
        </p>
        <p className="mt-1 text-sm text-ink-muted tabular-nums">
          {outcome.isBest ? (
            <span className="text-emerald-500">New best</span>
          ) : (
            <>
              Best {outcome.best}
              {unit}
            </>
          )}
          {outcome.result?.weekRank ? <> · #{outcome.result.weekRank} this week</> : null}
        </p>
        {!outcome.isBest && outcome.best > outcome.score && (
          <>
            <div aria-hidden className="mx-auto mt-3 h-1 w-full overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full bg-amber-500" style={{ width: `${share * 100}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
              {outcome.best - outcome.score}
              {unit} short of your best
            </p>
          </>
        )}
        {signedIn && (
          <p className="mt-2 min-h-4 text-xs text-ink-muted">
            {outcome.saving
              ? 'Saving your score…'
              : outcome.unsaved
                ? 'This score could not be saved.'
                : xp > 0
                  ? `+${xp} XP`
                  : outcome.result && outcome.result.xpRunsLeft === 0
                    ? "You've earned today's arcade XP."
                    : `Score ${game.minRewardScore}${unit} or more to earn ${ARCADE_XP_PER_RUN} XP.`}
          </p>
        )}
        <div className="mt-4 flex flex-col gap-2">
          <HudButton type="button" variant="primary" fullWidth onClick={onRestart} icon={<RotateCcw className="w-4 h-4" />}>
            Play again
          </HudButton>
          {!signedIn ? (
            <HudButton type="button" variant="secondary" fullWidth onClick={onSignUp} icon={<UserPlus className="w-4 h-4" />}>
              Sign up to save scores
            </HudButton>
          ) : (
            <Link
              to="/arcade"
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-control border border-line-subtle bg-surface-2 px-4 text-ui font-medium text-ink hover:border-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <Trophy className="w-4 h-4" aria-hidden="true" />
              Leaderboard
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}

/** Full screen on phones whose browser allows it (iPhones do not), to lose the address bar. */
function useFullScreen() {
  const [offered, setOffered] = useState(false)
  useEffect(() => {
    const check = () => setOffered(window.matchMedia('(pointer: coarse)').matches && Boolean(document.fullscreenEnabled) && !document.fullscreenElement)
    check()
    document.addEventListener('fullscreenchange', check)
    return () => {
      document.removeEventListener('fullscreenchange', check)
      // Leaving the game leaves full screen too.
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    }
  }, [])
  const enter = useCallback(() => {
    void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined)
  }, [])
  return { offered, enter }
}

/** The full-screen frame every arcade game plays in. Rendered into body so nothing sits over it. */
export function ArcadeFrame(props: ArcadeFrameProps) {
  const { game: gameId, screen, hud, best, outcome, signedIn, standIn, support, canvasRef, onRestart } = props
  const game = ARCADE_GAMES[gameId]
  const [authOpen, setAuthOpen] = useState(false)
  const unit = game.unit ? ` ${game.unit}` : ''
  const muted = useSyncExternalStore(subscribeArcadeMuted, isArcadeMuted, () => true)
  const fullScreen = useFullScreen()

  // Sound can only start after a press; any key counts.
  useEffect(() => {
    window.addEventListener('keydown', unlockArcadeSound)
    return () => window.removeEventListener('keydown', unlockArcadeSound)
  }, [])

  // The game owns the whole screen: nothing else scrolls or sits on top of it while it is open.
  useEffect(() => {
    const html = document.documentElement
    const before = { overflow: html.style.overflow, overscroll: html.style.overscrollBehavior }
    html.style.overflow = 'hidden'
    html.style.overscrollBehavior = 'none'
    return () => {
      html.style.overflow = before.overflow
      html.style.overscrollBehavior = before.overscroll
    }
  }, [])

  const edge = `max(0px, calc((100vw - 100dvh * ${props.field}) / 2))`

  const frame = (
    <div
      className="fixed inset-0 z-[100050] overflow-hidden bg-abyss font-sans text-ink select-none touch-none overscroll-none [-webkit-touch-callout:none] [-webkit-tap-highlight-color:transparent]"
      onPointerDown={(event) => {
        unlockArcadeSound()
        if (pointerOnControl(event)) return
        // Only the main mouse button plays; right and middle clicks do nothing.
        if (event.pointerType === 'mouse' && event.button !== 0) return
        event.preventDefault()
        // Keep hold of the press, so letting go outside the window (or over a button) still counts.
        try {
          event.currentTarget.setPointerCapture(event.pointerId)
        } catch {
          // The pointer has already gone.
        }
        props.onPointerDown?.(event)
      }}
      // A long press (holding a side to steer) must not open the phone's callout or menu.
      onContextMenu={(event) => event.preventDefault()}
      onPointerUp={(event) => {
        // Phones only count letting go as a press that may start sound.
        unlockArcadeSound()
        props.onPointerUp?.(event)
      }}
      onPointerCancel={(event) => props.onPointerUp?.(event)}
      onPointerMove={props.onPointerMove}
      data-testid={`${gameId}-game`}
      data-screen={screen}
      data-arcade-modal={authOpen ? 'open' : undefined}
    >
      {support !== false && <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-label={`${game.title} game`} />}
      {/* On a screen wider than the field, what lies past it sinks into the dark, so no one sees further ahead. */}
      {(['left', 'right'] as const).map((side) => (
        <div
          key={side}
          aria-hidden
          className="pointer-events-none absolute inset-y-0"
          style={{
            [side]: 0,
            width: edge,
            background: `linear-gradient(to ${side}, transparent, rgb(5 7 9 / 0.72) min(9vh, 45%), rgb(5 7 9 / 0.94) min(26vh, 85%))`,
          }}
        />
      ))}
      {/* A little darker toward the corners, to keep eyes on the action. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_62%,rgb(2_10_16/0.42)_100%)]" />
      {props.children}
      <CrashFlash hud={hud} />

      {support === false && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-ink-muted">
          This game needs 3D graphics, which this browser has turned off.
        </div>
      )}

      {support !== false && (
        <div
          aria-hidden={screen !== 'loading'}
          className={cn(
            'absolute inset-0 flex items-center justify-center bg-abyss transition-opacity duration-500',
            screen === 'loading' ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
        >
          {screen === 'loading' && <HUDSpinner />}
        </div>
      )}

      {/* Top bar: best on the left, the score in the middle, sound, pause and close on the right. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))]">
        <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-abyss/60 px-2.5 py-1 text-xs text-ink-body tabular-nums">
          Best {best === null ? <PendingBar className="h-3 w-7" /> : `${best}${unit}`}
        </span>
        {/* A pressed control lets go of the keyboard, so the next space jumps rather than pressing it again. */}
        <div className="flex items-center gap-1.5" onPointerUp={() => (document.activeElement as HTMLElement | null)?.blur?.()}>
          <button
            type="button"
            aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
            aria-pressed={!muted}
            onClick={(event) => {
              setArcadeMuted(!muted)
              if (event.detail > 0) event.currentTarget.blur()
            }}
            className={ROUND_BUTTON}
          >
            {muted ? <VolumeX className="h-5 w-5" aria-hidden="true" /> : <Volume2 className="h-5 w-5" aria-hidden="true" />}
          </button>
          {(screen === 'playing' || screen === 'resuming') && (
            <button type="button" aria-label="Pause" onClick={props.onPause} className={ROUND_BUTTON}>
              <Pause className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          <Link to="/arcade" aria-label="Close game" className={ROUND_BUTTON}>
            <X className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      </div>
      {screen !== 'loading' && <ScoreReadout hud={hud} unit={game.unit} over={screen === 'over'} />}

      {screen === 'ready' && (
        <div
          className={cn(
            'pointer-events-none absolute inset-x-0 flex flex-col items-center gap-1.5 px-4 text-center',
            props.readyAt === 'high'
              ? 'top-[max(20%,calc(env(safe-area-inset-top)+4.25rem))] max-sm:top-[max(20%,calc(env(safe-area-inset-top)+8rem))]'
              : 'bottom-[max(14%,calc(env(safe-area-inset-bottom)+2rem))] [@media(max-height:480px)]:bottom-[max(0.5rem,env(safe-area-inset-bottom))]',
          )}
        >
          <p className="font-grotesk text-3xl font-semibold tracking-tight text-ink [text-shadow:0_1px_12px_rgb(2_10_16/0.6)]">{game.title}</p>
          <span className="rounded-full bg-abyss/75 px-5 py-2.5 text-md font-medium text-ink motion-safe:animate-pulse">{props.readyAction}</span>
          <span className="max-w-lg rounded-card bg-abyss/60 px-3 py-1.5 text-xs text-ink-body text-pretty">{props.readyHint}</span>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
            {props.readyExtra}
            {fullScreen.offered && (
              <button type="button" onClick={fullScreen.enter} className={READY_PILL}>
                <Maximize className="h-3.5 w-3.5" aria-hidden="true" />
                Full screen
              </button>
            )}
            {standIn && (
              <Link to="/character" className={READY_PILL}>
                <Shell className="w-3.5 h-3.5" aria-hidden="true" />
                Make your own character first
              </Link>
            )}
          </div>
        </div>
      )}

      {screen === 'paused' && (
        <div className="absolute inset-0 flex items-center justify-center bg-abyss/55 p-4">
          <div role="dialog" aria-label="Paused" className="w-full max-w-xs rounded-card border border-line-subtle bg-surface-1 p-4 text-center shadow-menu sm:p-5">
            <p className="font-grotesk text-lg font-semibold text-ink">Paused</p>
            <div className="mt-3 flex flex-col gap-2">
              <HudButton type="button" variant="primary" fullWidth onClick={props.onResume} icon={<Play className="w-4 h-4" />}>
                Carry on
              </HudButton>
              <HudButton type="button" variant="secondary" fullWidth onClick={onRestart} icon={<RotateCcw className="w-4 h-4" />}>
                Start over
              </HudButton>
            </div>
          </div>
        </div>
      )}
      {screen === 'resuming' && <CountIn />}

      {screen === 'over' && outcome && (
        <ResultsCard game={game} outcome={outcome} signedIn={signedIn} at={props.resultsAt} onRestart={onRestart} onSignUp={() => setAuthOpen(true)} />
      )}
      {!signedIn && <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} initialMode="signup" />}
    </div>
  )

  return typeof document === 'undefined' ? null : createPortal(frame, document.body)
}

/** Small round-ended buttons under the ready message. */
export const READY_PILL =
  'pointer-events-auto inline-flex min-h-9 items-center gap-1.5 rounded-full bg-abyss/75 px-3.5 py-1.5 text-xs text-cyan-glow hover:text-cyan-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow'
