import React, { useCallback, useEffect, useRef } from 'react'
import { ArrowBigUp, ChevronsDown } from 'lucide-react'
import { getAssetUrl } from '@/lib/assets'
import { createRunner, FIELD_H, FIELD_W, stepRunner, type RunnerState } from '@/lib/arcade/current-runner-sim'
import type { RunnerScene } from '@/lib/arcade/current-runner-scene'
import { playArcadeSound } from '@/lib/arcade/sound'
import { ArcadeFrame, DOWN_CODES, JUMP_CODES, keyBelongsToPage, useTouchScreen } from './ArcadeShell'
import { TouchHint } from './TouchHint'
import { useArcadeGame } from './useArcadeGame'

/** A swipe down this long ducks instead of (or after) jumping. */
const SWIPE_PX = 26
/** On touch screens, holding this much of the left of the screen ducks. */
const DUCK_ZONE = 0.4

const loadScene = async (canvas: HTMLCanvasElement, options: object) => {
  const { createRunnerScene } = await import('@/lib/arcade/current-runner-scene')
  return createRunnerScene(canvas, {
    ...options,
    art: {
      backdrop: getAssetUrl('images/arcade/v1/current-runner-backdrop.jpg'),
      sand: getAssetUrl('textures/arcade/v1/runner-sand.webp'),
      rock: getAssetUrl('textures/arcade/v1/rock.webp'),
    },
  })
}

/**
 * Current Runner: the player's own character runs the seafloor as the current speeds up, jumping
 * urchins and coral and ducking jellyfish. The field is a fixed 16:9 window, so everyone sees the
 * same distance ahead.
 */
export function CurrentRunnerGame({ onFinished }: { onFinished?: () => void }) {
  const input = useRef({ jumpHeld: false, keyDown: false, swipeDown: false, zoneDown: false })
  const jumpPointer = useRef<{ id: number; y: number } | null>(null)
  const duckPointer = useRef<number | null>(null)
  const { touch, portrait } = useTouchScreen()

  const { frame, press, screen, screenRef } = useArcadeGame<RunnerState, RunnerScene>({
    game: 'current-runner',
    create: createRunner,
    loadScene,
    step(state, dt, pressed, view) {
      const i = input.current
      const events = stepRunner(state, dt, { jump: pressed, jumpHeld: i.jumpHeld, down: i.keyDown || i.swipeDown || i.zoneDown })
      if (events.jumped) {
        view.jump()
        playArcadeSound('jump')
      }
      if (events.landed) {
        view.land()
        playArcadeSound('land')
      }
      return events
    },
    onDeath(_state, view) {
      view.crash()
      playArcadeSound('crash')
    },
    release() {
      input.current = { jumpHeld: false, keyDown: false, swipeDown: false, zoneDown: false }
      jumpPointer.current = null
      duckPointer.current = null
    },
    showBest: (view, best) => view.setBest(best),
    onFinished,
  })

  /** A jump press (tap, click, key). Also starts, resumes and restarts. */
  const pressJump = useCallback(() => {
    if (press()) input.current.jumpHeld = true
  }, [press])

  // Keys: space, up, W or Enter jump (hold for higher); down or S ducks, or dives in the air.
  useEffect(() => {
    const onDown = (event: KeyboardEvent) => {
      if (keyBelongsToPage(event)) return
      if (JUMP_CODES.has(event.code)) {
        event.preventDefault()
        if (!event.repeat) pressJump()
      } else if (DOWN_CODES.has(event.code)) {
        event.preventDefault()
        input.current.keyDown = true
      }
    }
    const onUp = (event: KeyboardEvent) => {
      if (JUMP_CODES.has(event.code)) input.current.jumpHeld = false
      if (DOWN_CODES.has(event.code)) input.current.keyDown = false
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
    }
  }, [pressJump])

  // Touch and mouse: a tap jumps (held, higher). On a touch screen, holding the left part of the
  // screen ducks (or dives in the air) without jumping first; a swipe down anywhere still ducks.
  const onPointerDown = useCallback(
    (event: React.PointerEvent) => {
      const inPlay = screenRef.current === 'playing' || screenRef.current === 'resuming'
      if (event.pointerType !== 'mouse' && inPlay && event.clientX < window.innerWidth * DUCK_ZONE) {
        duckPointer.current = event.pointerId
        input.current.zoneDown = true
        return
      }
      // A runner needs the jump at once, so a press jumps; a swipe down after it cancels the hold
      // (a short hop, or a dive if already up) and ducks.
      jumpPointer.current = { id: event.pointerId, y: event.clientY }
      pressJump()
    },
    [pressJump, screenRef],
  )
  const onPointerMove = useCallback((event: React.PointerEvent) => {
    const p = jumpPointer.current
    if (!p || p.id !== event.pointerId || input.current.swipeDown || event.clientY - p.y < SWIPE_PX) return
    input.current.jumpHeld = false
    input.current.swipeDown = true
  }, [])
  const onPointerUp = useCallback((event: React.PointerEvent) => {
    if (duckPointer.current === event.pointerId) {
      duckPointer.current = null
      input.current.zoneDown = false
    } else if (jumpPointer.current?.id === event.pointerId) {
      jumpPointer.current = null
      input.current.jumpHeld = false
      input.current.swipeDown = false
    }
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
          ? `Tap the right side to jump, hold for higher. Hold the left side to duck.${portrait ? ' Turn your phone sideways for a bigger view.' : ''}`
          : 'Space or click to jump, hold for higher. Down arrow to duck.'
      }
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {touch && (screen === 'ready' || screen === 'playing' || screen === 'resuming') && (
        <TouchHint
          faded={screen === 'playing'}
          left={
            <>
              <ChevronsDown className="h-4 w-4" />
              Hold to duck
            </>
          }
          right={
            <>
              Tap to jump
              <ArrowBigUp className="h-4 w-4" />
            </>
          }
        />
      )}
    </ArcadeFrame>
  )
}

export default CurrentRunnerGame
