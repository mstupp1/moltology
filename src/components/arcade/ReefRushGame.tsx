import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAvatar3D } from '@/hooks/useAvatar3D'
import { lookFromConfig } from '@/lib/avatar3d/look'
import { mark3DUnavailable } from '@/lib/avatar3d-support'
import { getAssetUrl } from '@/lib/assets'
import { createReefRush, stepReefRush, type ReefState } from '@/lib/arcade/reef-rush-sim'
import type { ReefScene } from '@/lib/arcade/reef-rush-scene'
import { arcadeBuzz, playArcadeSound } from '@/lib/arcade/sound'
import { ArcadeFrame, HIT_STOP_MS, RESULTS_DELAY_MS, keyBelongsToPage, randomSeed, useArcadeRuns, usePauseWhenHidden, type ArcadeScreen } from './ArcadeShell'
import { usePlayerCharacter } from './usePlayerCharacter'

const STEP = 1 / 120
const JUMP_KEYS = new Set([' ', 'ArrowUp', 'w', 'W', 'Enter'])
/** The furthest this browser has run, for the gold post in the reef (the score adds bonuses). */
const FURTHEST_KEY = 'moltology:arcade:reef-rush:furthest'

function readFurthest(): number {
  try {
    return Number(window.localStorage.getItem(FURTHEST_KEY)) || 0
  } catch {
    return 0
  }
}

function writeFurthest(metres: number) {
  try {
    window.localStorage.setItem(FURTHEST_KEY, String(metres))
  } catch {
    // Storage blocked: the post lasts for this visit only.
  }
}

/**
 * Reef Rush: the player's own character runs a sunlit reef on its own while the player jumps:
 * stomping snails, clearing pits, vents and urchins, and bonking geodes for pearls and a fresh
 * shell that molts it bigger. The field is a fixed 16:9 window, so everyone sees the same reef ahead.
 */
export function ReefRushGame({ onFinished }: { onFinished?: () => void }) {
  const player = usePlayerCharacter()
  const support = useAvatar3D()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<ReefScene | null>(null)
  const stateRef = useRef<ReefState>(createReefRush(randomSeed()))
  const input = useRef({ jump: false, jumpHeld: false })
  const pointerId = useRef<number | null>(null)
  const screenRef = useRef<ArcadeScreen>('loading')
  const overAtRef = useRef(0)
  const [screen, setScreenState] = useState<ArcadeScreen>('loading')
  const [score, setScore] = useState(0)
  const [flash, setFlash] = useState(0)
  const [portrait, setPortrait] = useState(false)
  const [touch, setTouch] = useState(false)
  const [crashPulse, setCrashPulse] = useState(0)
  const [bestPulse, setBestPulse] = useState(0)
  const bestRef = useRef(0)
  const beatBestRef = useRef(false)
  const furthestRef = useRef(0)
  const setScreen = useCallback((next: ArcadeScreen) => {
    screenRef.current = next
    setScreenState(next)
  }, [])

  const look = useMemo(() => (player.config ? lookFromConfig(player.config) : null), [player.config])
  const signedIn = Boolean(player.userId)
  const { best, outcome, setOutcome, requestTicket, finish } = useArcadeRuns('reef-rush', {
    signedIn,
    isGuest: player.isGuest,
    onFinished,
    onSeed: (seed) => {
      if (stateRef.current.phase === 'ready') stateRef.current = createReefRush(seed)
    },
  })

  useEffect(() => {
    bestRef.current = best
  }, [best])

  useEffect(() => {
    setTouch(window.matchMedia('(pointer: coarse)').matches)
    furthestRef.current = readFurthest()
  }, [])

  useEffect(() => {
    const check = () => setPortrait(window.innerWidth / window.innerHeight < 0.8)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  // The scene and the game loop.
  useEffect(() => {
    if (!support) return
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    let raf = 0
    let observer: ResizeObserver | null = null
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const quality = window.matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) <= 4 ? 'low' : 'high'
    void import('@/lib/arcade/reef-rush-scene')
      .then(({ createReefRushScene }) => {
        if (cancelled) return
        const scene = createReefRushScene(canvas, {
          quality,
          reducedMotion,
          onContextLost: mark3DUnavailable,
          art: {
            backdrop: getAssetUrl('images/arcade/v1/reef-rush-backdrop.jpg'),
            rock: getAssetUrl('textures/arcade/v1/reef-ledge.webp'),
            sand: getAssetUrl('textures/arcade/v1/runner-sand.webp'),
            brick: getAssetUrl('textures/arcade/v1/coral-brick.webp'),
            geode: getAssetUrl('textures/arcade/v1/geode.webp'),
            vent: getAssetUrl('textures/arcade/v1/vent-crust.webp'),
          },
        })
        sceneRef.current = scene
        scene.setBest(furthestRef.current)
        observer = new ResizeObserver(() => scene.resize())
        observer.observe(canvas)
        let last = performance.now()
        let carry = 0
        let shownScore = 0
        let freezeUntil = 0
        const tick = (now: number) => {
          raf = requestAnimationFrame(tick)
          const dt = Math.min(0.1, (now - last) / 1000)
          last = now
          const state = stateRef.current
          const current = screenRef.current
          // Paused, loading, or the beat of stillness right after a crash or a molt.
          if (current === 'paused' || current === 'loading' || now < freezeUntil) {
            carry = 0
            scene.draw(state, 0, now / 1000)
            return
          }
          carry += dt
          const i = input.current
          let jump = i.jump
          i.jump = false
          while (carry >= STEP) {
            carry -= STEP
            const events = stepReefRush(state, STEP, { jump, jumpHeld: i.jumpHeld })
            if (events.jumped) {
              scene.jump()
              playArcadeSound('jump')
            }
            if (events.landed && !events.launched) {
              scene.land()
              playArcadeSound('land')
            }
            if (events.bonked) {
              scene.bonk()
              playArcadeSound(events.broke ? 'crack' : 'bonk')
            }
            if (events.pearls > 0) playArcadeSound('pearl')
            if (events.shellOut) playArcadeSound('spring')
            if (events.stomped) {
              scene.stomp()
              playArcadeSound('stomp')
              arcadeBuzz(15)
            }
            if (events.launched) {
              scene.launch()
              playArcadeSound('spring')
            }
            if (events.grew) {
              scene.grow()
              playArcadeSound('molt')
              freezeUntil = now + 220
            }
            if (events.shrank) {
              scene.shed()
              playArcadeSound('shed')
              arcadeBuzz([20, 30, 20])
              freezeUntil = now + 160
            }
            if (!beatBestRef.current && bestRef.current > 0 && state.score > bestRef.current) {
              beatBestRef.current = true
              setBestPulse((n) => n + 1)
              playArcadeSound('best')
            } else if (events.milestone) playArcadeSound('milestone')
            if (events.milestone) setFlash((n) => n + 1)
            if (events.died) {
              scene.crash()
              playArcadeSound(state.cause === 'pit' ? 'fall' : 'crash')
              arcadeBuzz([30, 40, 60])
              setCrashPulse((n) => n + 1)
              freezeUntil = now + HIT_STOP_MS
              carry = 0
              overAtRef.current = performance.now()
              if (state.camX > furthestRef.current) {
                furthestRef.current = Math.floor(state.camX)
                writeFurthest(furthestRef.current)
              }
              setScreen('over')
              break
            }
            if (jump && state.phase === 'playing' && screenRef.current === 'ready') setScreen('playing')
            jump = false
            if (now < freezeUntil) {
              carry = 0
              break
            }
          }
          if (state.score !== shownScore) {
            shownScore = state.score
            setScore(state.score)
          }
          scene.draw(state, dt, now / 1000)
        }
        raf = requestAnimationFrame(tick)
      })
      .catch(() => mark3DUnavailable())
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      observer?.disconnect()
      sceneRef.current?.dispose()
      sceneRef.current = null
    }
  }, [support, setScreen])

  // Put the player's character on the reef once both it and the scene are ready.
  useEffect(() => {
    if (!look) return
    let cancelled = false
    const place = () => {
      if (cancelled) return
      const scene = sceneRef.current
      if (!scene) {
        requestAnimationFrame(place)
        return
      }
      scene.setLook(look)
      if (screenRef.current === 'loading') {
        requestTicket()
        setScreen('ready')
      }
    }
    place()
    return () => {
      cancelled = true
    }
  }, [look, requestTicket, setScreen])

  useEffect(() => {
    if (screen !== 'over') return
    let cancelled = false
    void finish(stateRef.current.score, () => cancelled)
    return () => {
      cancelled = true
    }
  }, [screen, finish])

  const restart = useCallback(() => {
    stateRef.current = createReefRush(randomSeed())
    beatBestRef.current = false
    sceneRef.current?.reset()
    sceneRef.current?.setBest(furthestRef.current)
    setScore(0)
    setOutcome(null)
    requestTicket()
    setScreen('ready')
  }, [requestTicket, setScreen, setOutcome])

  /** A jump press (tap, click, key). Also starts, resumes and restarts. */
  const pressJump = useCallback(() => {
    const current = screenRef.current
    if (current === 'loading') return
    if (current === 'paused') {
      setScreen('playing')
      return
    }
    if (current === 'over') {
      if (performance.now() - overAtRef.current > RESULTS_DELAY_MS * 1.5) restart()
      return
    }
    input.current.jump = true
    input.current.jumpHeld = true
  }, [restart, setScreen])

  // Keys: space, up, W or Enter jump; hold for higher.
  useEffect(() => {
    const onDown = (event: KeyboardEvent) => {
      if (keyBelongsToPage(event)) return
      if (!JUMP_KEYS.has(event.key)) return
      event.preventDefault()
      if (!event.repeat) pressJump()
    }
    const onUp = (event: KeyboardEvent) => {
      if (JUMP_KEYS.has(event.key)) input.current.jumpHeld = false
    }
    const onBlur = () => {
      input.current.jumpHeld = false
      pointerId.current = null
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [pressJump])

  usePauseWhenHidden(screenRef, setScreen)

  // Local dev only: the live state, for screenshot scripts to set up a scene.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    ;(window as unknown as { __arcadeState?: unknown }).__arcadeState = stateRef
  }, [])

  // Touch and mouse: a press anywhere jumps, held for higher.
  const onPointerDown = useCallback(
    (event: React.PointerEvent) => {
      pointerId.current = event.pointerId
      pressJump()
    },
    [pressJump],
  )
  const onPointerUp = useCallback((event: React.PointerEvent) => {
    if (pointerId.current !== event.pointerId) return
    pointerId.current = null
    input.current.jumpHeld = false
  }, [])

  return (
    <ArcadeFrame
      game="reef-rush"
      screen={screen}
      score={score}
      best={best}
      outcome={outcome}
      signedIn={signedIn}
      standIn={player.standIn}
      support={support}
      canvasRef={canvasRef}
      onRestart={restart}
      readyAction="Tap to run"
      readyAt="high"
      resultsAt="high"
      readyHint={
        touch
          ? `Tap to jump, hold for higher. Land on snails, hit geodes from below.${portrait ? ' Turn your phone sideways for a bigger view.' : ''}`
          : 'Space or click to jump, hold for higher. Land on snails, hit geodes from below.'
      }
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      scorePulse={flash}
      crashPulse={crashPulse}
      bestPulse={bestPulse}
      onPause={() => setScreen('paused')}
    >
      {/* On a screen wider than 16:9 the field is a band in the middle; what lies past it is dimmed. */}
      <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-[max(0px,calc((100vw-100dvh*1.7778)/2))] bg-gradient-to-r from-abyss/85 to-abyss/55" />
      <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-[max(0px,calc((100vw-100dvh*1.7778)/2))] bg-gradient-to-l from-abyss/85 to-abyss/55" />
    </ArcadeFrame>
  )
}

export default ReefRushGame
