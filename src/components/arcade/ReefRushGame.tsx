import React, { useCallback, useEffect, useRef } from 'react'
import { getAssetUrl } from '@/lib/assets'
import { createReefRush, FIELD_H, FIELD_W, stepReefRush, type ReefState } from '@/lib/arcade/reef-rush-sim'
import type { ReefScene } from '@/lib/arcade/reef-rush-scene'
import { arcadeBuzz, playArcadeSound } from '@/lib/arcade/sound'
import { ArcadeFrame, JUMP_CODES, keyBelongsToPage, useTouchScreen } from './ArcadeShell'
import { useArcadeGame } from './useArcadeGame'

/** The furthest this browser has run, for the gold post in the reef (the score adds bonuses). */
const FURTHEST_KEY = 'moltology:arcade:reef-rush:furthest'
/** Pearls taken within this long of each other play a rising run of notes. */
const PEARL_RUN_S = 0.9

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

const loadScene = async (canvas: HTMLCanvasElement, options: object) => {
  const { createReefRushScene } = await import('@/lib/arcade/reef-rush-scene')
  return createReefRushScene(canvas, {
    ...options,
    art: {
      backdrop: getAssetUrl('images/arcade/v1/reef-rush-backdrop.jpg'),
      ledge: getAssetUrl('textures/arcade/v1/reef-ledge.webp'),
      rock: getAssetUrl('textures/arcade/v1/rock.webp'),
      brick: getAssetUrl('textures/arcade/v1/coral-brick.webp'),
      geode: getAssetUrl('textures/arcade/v1/geode.webp'),
      vent: getAssetUrl('textures/arcade/v1/vent-crust.webp'),
    },
  })
}

/**
 * Reef Rush: the player's own character runs a sunlit reef on its own while the player jumps:
 * stomping snails, clearing pits, vents and urchins, and bonking geodes for pearls and a fresh
 * shell that molts it bigger. The field is a fixed 16:9 window, so everyone sees the same reef ahead.
 */
export function ReefRushGame({ onFinished }: { onFinished?: () => void }) {
  const jumpHeld = useRef(false)
  const pointerId = useRef<number | null>(null)
  const furthest = useRef<number | null>(null)
  /** Runs of pearls and stomps, for sounds that climb. */
  const streak = useRef({ pearls: 0, pearlAt: -9, stomps: 0 })
  const { touch, portrait } = useTouchScreen()

  const { frame, press } = useArcadeGame<ReefState, ReefScene>({
    game: 'reef-rush',
    create: createReefRush,
    loadScene,
    step(state, dt, pressed, view) {
      const events = stepReefRush(state, dt, { jump: pressed, jumpHeld: jumpHeld.current })
      const run = streak.current
      if (events.jumped) {
        view.jump()
        playArcadeSound('jump')
      }
      if (events.landed) {
        run.stomps = 0
        if (!events.launched) {
          view.land()
          playArcadeSound('land')
        }
      }
      if (events.bonked) {
        view.bonk(events.broke)
        playArcadeSound(events.broke ? 'crack' : 'bonk')
        arcadeBuzz(10)
      }
      if (events.pearls > 0) {
        run.pearls = state.time - run.pearlAt < PEARL_RUN_S ? run.pearls + 1 : 0
        run.pearlAt = state.time
        playArcadeSound('pearl', run.pearls)
      }
      if (events.shellOut) playArcadeSound('spring')
      if (events.stomped) {
        view.stomp()
        playArcadeSound('stomp', run.stomps++)
        arcadeBuzz(15)
      }
      if (events.launched) {
        view.launch()
        playArcadeSound('spring')
      }
      if (events.grew) {
        view.grow()
        playArcadeSound('molt')
      }
      if (events.shrank) {
        view.shed()
        playArcadeSound('shed')
        arcadeBuzz([20, 30, 20])
      }
      return { died: events.died, milestone: events.milestone, hold: events.grew ? 200 : events.shrank ? 150 : undefined }
    },
    onDeath(state, view) {
      view.crash()
      playArcadeSound(state.cause === 'pit' ? 'fall' : 'crash')
      const ran = Math.floor(state.camX)
      if (ran > (furthest.current ?? 0)) {
        furthest.current = ran
        writeFurthest(ran)
      }
    },
    release() {
      jumpHeld.current = false
      pointerId.current = null
    },
    onStart() {
      streak.current = { pearls: 0, pearlAt: -9, stomps: 0 }
    },
    // The post marks metres run, not the score (which adds bonuses).
    showBest(view) {
      furthest.current ??= readFurthest()
      view.setBest(furthest.current)
    },
    onFinished,
  })

  /** A jump press (tap, click, key). Also starts, resumes and restarts. */
  const pressJump = useCallback(() => {
    if (press()) jumpHeld.current = true
  }, [press])

  // Keys: space, up, W or Enter jump; hold for higher.
  useEffect(() => {
    const onDown = (event: KeyboardEvent) => {
      if (!JUMP_CODES.has(event.code) || keyBelongsToPage(event)) return
      event.preventDefault()
      if (!event.repeat) pressJump()
    }
    const onUp = (event: KeyboardEvent) => {
      if (JUMP_CODES.has(event.code)) jumpHeld.current = false
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
    }
  }, [pressJump])

  // Touch and mouse: a press anywhere jumps, held for higher. With two thumbs, the newest press counts.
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
    jumpHeld.current = false
  }, [])

  return (
    <ArcadeFrame
      {...frame}
      field={FIELD_W / FIELD_H}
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
    />
  )
}

export default ReefRushGame
