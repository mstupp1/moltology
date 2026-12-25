import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAvatar3D } from '@/hooks/useAvatar3D'
import { lookFromConfig } from '@/lib/avatar3d/look'
import { mark3DUnavailable } from '@/lib/avatar3d-support'
import type { ArcadeGameId } from '@/lib/arcade'
import type { ArcadeScene, ArcadeSceneOptions } from '@/lib/arcade/arcade-stage'
import { createFrameSmoother, stepsFor } from '@/lib/arcade/frame-pacing'
import { arcadeBuzz, playArcadeSound, prepareArcadeSound, setArcadeAmbience } from '@/lib/arcade/sound'
import { HIT_STOP_MS, REPLAY_DELAY_MS, RESUME_BEATS, RESUME_BEAT_MS, randomSeed, useArcadeRuns, usePauseWhenHidden, type ArcadeFrameProps, type ArcadeScreen } from './ArcadeShell'
import { createArcadeHud } from './arcade-hud'
import { usePlayerCharacter } from './usePlayerCharacter'

/** How long the first ready screen waits for the server's seed before the player can start anyway. */
const SEED_WAIT_MS = 1200

/** What a step of a game reports back to the loop. */
export interface StepReport {
  /** The run just ended. */
  died?: boolean
  /** Every 100 metres, or every 10 gaps. */
  milestone?: boolean
  /** Hold still this long (ms), for a molt or a hard knock. */
  hold?: number
}

export interface ArcadeGameSpec<State extends { phase: string; score: number }, View extends ArcadeScene<State>> {
  game: ArcadeGameId
  create: (seed: number) => State
  /** Imports the scene (three.js) and builds it on the canvas. */
  loadScene: (canvas: HTMLCanvasElement, options: ArcadeSceneOptions) => Promise<View>
  /** Move the rules on one step and play its sounds and pictures. `pressed` is a press since the last step. */
  step: (state: State, dt: number, pressed: boolean, view: View) => StepReport
  /** The run ended: how it looks and sounds. */
  onDeath: (state: State, view: View) => void
  /** Let go of everything held (a pause, a lost window, a new run). */
  release?: () => void
  /** A run is starting. */
  onStart?: () => void
  /** Show the player's best in the world. */
  showBest?: (view: View, best: number) => void
  onFinished?: () => void
}

/**
 * Everything the arcade games share while they run: building the scene, the frame loop, pausing and
 * counting back in, the server's run ticket, results and replay. A game passes its rules and scene,
 * wires its own controls to `press`, and spreads `frame` onto ArcadeFrame.
 */
export function useArcadeGame<State extends { phase: string; score: number }, View extends ArcadeScene<State>>(spec: ArcadeGameSpec<State, View>) {
  const specRef = useRef(spec)
  specRef.current = spec
  const player = usePlayerCharacter()
  const support = useAvatar3D()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewRef = useRef<View | null>(null)
  const [view, setView] = useState<View | null>(null)
  const [hud] = useState(createArcadeHud)
  const stateRef = useRef<State>(null as unknown as State)
  if (stateRef.current === null) stateRef.current = spec.create(randomSeed())
  const pressedRef = useRef(false)
  const screenRef = useRef<ArcadeScreen>('loading')
  const [screen, setScreenState] = useState<ArcadeScreen>('loading')
  const overAtRef = useRef(0)
  const bestRef = useRef(0)
  const beatBestRef = useRef(false)
  /** Something changed while the picture was still (a resize), so draw it once more. */
  const staleRef = useRef(true)

  const setScreen = useCallback((next: ArcadeScreen) => {
    if (screenRef.current === next) return
    screenRef.current = next
    staleRef.current = true
    if (next === 'paused' || next === 'over') {
      pressedRef.current = false
      specRef.current.release?.()
    }
    setScreenState(next)
  }, [])

  const { best, outcome, setOutcome, requestTicket, finish } = useArcadeRuns(spec.game, {
    userId: player.userId,
    isGuest: player.isGuest,
    onFinished: spec.onFinished,
    // Use the server's seed if the run has not started yet.
    onSeed: (seed) => {
      if (stateRef.current.phase !== 'ready' || pressedRef.current) return
      stateRef.current = specRef.current.create(seed)
      viewRef.current?.reset()
      staleRef.current = true
    },
  })

  useEffect(() => {
    // The mark to beat stays put through a run; a new best moves it for the next one.
    bestRef.current = best ?? 0
    if (view) specRef.current.showBest?.(view, best ?? 0)
  }, [best, view])

  // The scene and the frame loop.
  useEffect(() => {
    if (!support) return
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    let raf = 0
    let observer: ResizeObserver | null = null
    let scene: View | null = null
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const quality = window.matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) <= 4 ? 'low' : 'high'
    void specRef.current
      .loadScene(canvas, { quality, reducedMotion, onContextLost: mark3DUnavailable })
      .then((built) => {
        if (cancelled) {
          built.dispose()
          return
        }
        scene = built
        viewRef.current = built
        prepareArcadeSound()
        observer = new ResizeObserver(() => {
          built.resize()
          staleRef.current = true
        })
        observer.observe(canvas)
        const smoother = createFrameSmoother()
        let last = performance.now()
        // Play time: stands still while paused or held, so nothing jumps when it carries on.
        let clock = 0
        let holdUntil = 0
        const tick = (now: number) => {
          raf = requestAnimationFrame(tick)
          const real = Math.max(0, now - last)
          last = now
          const current = screenRef.current
          if (current === 'loading') return
          const still = current === 'paused' || current === 'resuming' || now < holdUntil
          if (still) {
            // Nothing is moving, so there is nothing to draw: a paused game rests the battery.
            smoother.reset()
            if (staleRef.current) built.draw(stateRef.current, 0, clock)
            staleRef.current = false
            return
          }
          built.pace(real)
          const seconds = smoother.next(real) / 1000
          const { count, dt } = stepsFor(seconds)
          const state = stateRef.current
          const game = specRef.current
          for (let i = 0; i < count; i++) {
            const pressed = pressedRef.current
            pressedRef.current = false
            const waiting = state.phase === 'ready'
            if (waiting && pressed) game.onStart?.()
            const report = game.step(state, dt, pressed, built)
            if (waiting && state.phase === 'playing') setScreen('playing')
            if (!beatBestRef.current && bestRef.current > 0 && state.score > bestRef.current) {
              beatBestRef.current = true
              hud.play('best')
              playArcadeSound('best')
            } else if (report.milestone) playArcadeSound('milestone')
            if (report.milestone) hud.play('milestone')
            if (report.died) {
              game.onDeath(state, built)
              arcadeBuzz([30, 40, 60])
              hud.play('crash')
              holdUntil = now + HIT_STOP_MS
              overAtRef.current = now
              setScreen('over')
              break
            }
            if (report.hold) {
              holdUntil = now + report.hold
              break
            }
          }
          hud.setScore(state.score)
          clock += seconds
          built.draw(state, seconds, clock)
        }
        raf = requestAnimationFrame(tick)
        setView(built)
      })
      .catch((error) => {
        if (import.meta.env.DEV) console.error('Arcade scene failed to build', error)
        if (!cancelled) mark3DUnavailable()
      })
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      observer?.disconnect()
      scene?.dispose()
      viewRef.current = null
      setView(null)
    }
  }, [support, setScreen, hud])

  // The player's own character, once both it and the scene are here. The first run waits for the
  // painted art, the shaders and (briefly) the server's seed, so nothing pops in or hitches.
  const look = useMemo(() => (player.config ? lookFromConfig(player.config) : null), [player.config])
  useEffect(() => {
    if (!look || !view) return
    let cancelled = false
    view.setLook(look)
    staleRef.current = true
    if (screenRef.current !== 'loading') return
    const ticket = requestTicket()
    void Promise.all([view.ready(), Promise.race([ticket, new Promise((resolve) => setTimeout(resolve, SEED_WAIT_MS))])]).then(() => {
      if (cancelled || screenRef.current !== 'loading') return
      view.draw(stateRef.current, 0, 0)
      setScreen('ready')
    })
    return () => {
      cancelled = true
    }
  }, [look, view, requestTicket, setScreen])

  // A finished run: save it (members), keep the best, show the results.
  useEffect(() => {
    if (screen !== 'over') return
    let cancelled = false
    void finish(stateRef.current.score, () => cancelled)
    return () => {
      cancelled = true
    }
  }, [screen, finish])

  // Counting back in after a pause.
  useEffect(() => {
    if (screen !== 'resuming') return
    const timer = setTimeout(() => {
      if (screenRef.current === 'resuming') setScreen('playing')
    }, RESUME_BEATS * RESUME_BEAT_MS)
    return () => clearTimeout(timer)
  }, [screen, setScreen])

  // The sound of the water while a run is on, and a screen that stays awake (tilt has no touches).
  useEffect(() => {
    setArcadeAmbience(screen === 'playing' || screen === 'ready')
    if (screen !== 'playing') return
    let lock: { release: () => Promise<void> } | null = null
    let over = false
    void navigator.wakeLock
      ?.request('screen')
      .then((held) => {
        if (over) void held.release()
        else lock = held
      })
      .catch(() => undefined)
    return () => {
      over = true
      void lock?.release().catch(() => undefined)
    }
  }, [screen])
  useEffect(() => () => setArcadeAmbience(false), [])

  /** A new run, starting at once: one press from the results back into the water. */
  const restart = useCallback(() => {
    specRef.current.release?.()
    stateRef.current = specRef.current.create(randomSeed())
    beatBestRef.current = false
    viewRef.current?.reset()
    if (viewRef.current) specRef.current.showBest?.(viewRef.current, bestRef.current)
    hud.setScore(0)
    setOutcome(null)
    void requestTicket()
    pressedRef.current = true
    setScreen('ready')
  }, [hud, requestTicket, setOutcome, setScreen])

  /**
   * The main press (tap, click or key). It also resumes and replays. Returns whether it was play, so
   * a game knows to treat it as held.
   */
  const press = useCallback((): boolean => {
    switch (screenRef.current) {
      case 'loading':
      case 'resuming':
        return false
      case 'paused':
        setScreen('resuming')
        return false
      case 'over':
        if (performance.now() - overAtRef.current < REPLAY_DELAY_MS) return false
        restart()
        return true
      default:
        pressedRef.current = true
        return true
    }
  }, [restart, setScreen])

  usePauseWhenHidden(screenRef, setScreen)
  useEffect(() => {
    const letGo = () => specRef.current.release?.()
    window.addEventListener('blur', letGo)
    return () => window.removeEventListener('blur', letGo)
  }, [])

  // Local dev only: the live state, for screenshot scripts to set up a scene.
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __arcadeState?: unknown }).__arcadeState = stateRef
  }, [])

  const pause = useCallback(() => {
    if (screenRef.current === 'playing' || screenRef.current === 'resuming') setScreen('paused')
  }, [setScreen])
  const resume = useCallback(() => {
    if (screenRef.current === 'paused') setScreen('resuming')
  }, [setScreen])

  const frame: Pick<
    ArcadeFrameProps,
    'game' | 'screen' | 'hud' | 'best' | 'outcome' | 'signedIn' | 'standIn' | 'support' | 'canvasRef' | 'onRestart' | 'onPause' | 'onResume'
  > = {
    game: spec.game,
    screen,
    hud,
    best,
    outcome,
    signedIn: Boolean(player.userId),
    standIn: player.standIn,
    support,
    canvasRef,
    onRestart: restart,
    onPause: pause,
    onResume: resume,
  }
  return { frame, press, screen, screenRef, stateRef }
}
