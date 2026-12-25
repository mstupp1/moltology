import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Smartphone } from 'lucide-react'
import { getAssetUrl } from '@/lib/assets'
import { createHopper, FIELD_H, FIELD_W, stepHopper, type HopperState } from '@/lib/arcade/vent-hopper-sim'
import type { HopperScene } from '@/lib/arcade/vent-hopper-scene'
import { arcadeBuzz, playArcadeSound } from '@/lib/arcade/sound'
import { ArcadeFrame, JUMP_CODES, keyBelongsToPage, LEFT_CODES, READY_PILL, RIGHT_CODES, useTouchScreen } from './ArcadeShell'
import { TouchHint } from './TouchHint'
import { useArcadeGame } from './useArcadeGame'

/** Degrees of tilt for full steer, and the dead zone around level. */
const TILT_FULL = 18
const TILT_DEAD = 1.5
/** The way the phone is held when a run starts counts as level, up to this many degrees. */
const TILT_ZERO_MAX = 12

type Side = -1 | 1
type OrientationPermission = { requestPermission?: () => Promise<'granted' | 'denied'> }

/** Left-right tilt of the device in degrees, whichever way up the screen is. */
function sideTilt(event: DeviceOrientationEvent): number | null {
  if (event.gamma === null || event.beta === null) return null
  const angle = screen.orientation?.angle ?? 0
  if (angle === 90) return event.beta
  if (angle === 270 || angle === -90) return -event.beta
  if (angle === 180) return -event.gamma
  return event.gamma
}

/**
 * Tilt steering on phones and tablets. Phones that ask before sharing it (iPhones) only do so from
 * a finished tap on something, so `mustAsk` asks for a button that calls `ask`.
 */
function useTilt() {
  const tilt = useRef({ on: false, raw: 0, zero: 0 })
  const [mustAsk, setMustAsk] = useState(false)
  useEffect(() => {
    const onOrient = (event: DeviceOrientationEvent) => {
      const side = sideTilt(event)
      if (side === null) return
      if (!tilt.current.on) setMustAsk(false)
      tilt.current.on = true
      tilt.current.raw = side
    }
    const Orientation = window.DeviceOrientationEvent as unknown as OrientationPermission | undefined
    setMustAsk(Boolean(Orientation?.requestPermission) && window.matchMedia('(pointer: coarse)').matches)
    window.addEventListener('deviceorientation', onOrient)
    return () => window.removeEventListener('deviceorientation', onOrient)
  }, [])
  const ask = useCallback(() => {
    const Orientation = window.DeviceOrientationEvent as unknown as OrientationPermission | undefined
    // Refused or unavailable: holding a side of the screen still steers.
    Orientation?.requestPermission?.().then(
      () => setMustAsk(false),
      () => setMustAsk(false),
    )
  }, [])
  /** However the phone is held now counts as level. */
  const level = useCallback(() => {
    tilt.current.zero = Math.max(-TILT_ZERO_MAX, Math.min(TILT_ZERO_MAX, tilt.current.raw))
  }, [])
  const steer = useCallback(() => {
    if (!tilt.current.on) return 0
    const t = tilt.current.raw - tilt.current.zero
    if (Math.abs(t) < TILT_DEAD) return 0
    return Math.max(-1, Math.min(1, (t - Math.sign(t) * TILT_DEAD) / (TILT_FULL - TILT_DEAD)))
  }, [])
  return { mustAsk, ask, level, steer }
}

const loadScene = async (canvas: HTMLCanvasElement, options: object) => {
  const { createHopperScene } = await import('@/lib/arcade/vent-hopper-scene')
  return createHopperScene(canvas, {
    ...options,
    art: {
      backdrop: getAssetUrl('images/arcade/v1/vent-hopper-backdrop.jpg'),
      sponge: getAssetUrl('textures/arcade/v1/sponge.webp'),
      coral: getAssetUrl('textures/arcade/v1/plate-coral.webp'),
      rock: getAssetUrl('textures/arcade/v1/rock.webp'),
      sand: getAssetUrl('textures/arcade/v1/sand.webp'),
    },
  })
}

const sideOf = (event: React.PointerEvent): Side => (event.clientX < window.innerWidth / 2 ? -1 : 1)

/**
 * Vent Hopper: the player's own character bounces up a vent shaft from pad to pad, steering left
 * and right (tilt, holding a side of the screen, or the arrow keys). The field is a fixed 9:16
 * window, so everyone sees the same distance up.
 */
export function VentHopperGame({ onFinished }: { onFinished?: () => void }) {
  /** Sides held on the keyboard and by each finger, oldest first: the newest wins. */
  const keys = useRef<{ code: string; side: Side }[]>([])
  const pointers = useRef(new Map<number, Side>())
  const { touch, portrait } = useTouchScreen()
  const { mustAsk, ask, level, steer: tiltSteer } = useTilt()

  /** The steer this moment: a held side of the screen first, then keys, then tilt. */
  const steer = () => {
    const held = [...pointers.current.values()].pop() ?? keys.current.at(-1)?.side
    return held ?? tiltSteer()
  }

  const { frame, press, screen, screenRef } = useArcadeGame<HopperState, HopperScene>({
    game: 'vent-hopper',
    create: createHopper,
    loadScene,
    step(state, dt, pressed, view) {
      const events = stepHopper(state, dt, { start: pressed, steer: steer() })
      if (events.bounced) {
        view.bounce(events.bounced, state.lastPad)
        playArcadeSound(events.bounced === 'clam' ? 'spring' : 'bounce')
        if (events.bounced === 'clam') arcadeBuzz(15)
      }
      if (events.broke) {
        view.crack()
        playArcadeSound('crack')
      }
      if (events.hit) {
        view.hit()
        playArcadeSound('hit')
        arcadeBuzz(40)
      }
      return { died: events.died, milestone: events.milestone, hold: events.hit ? 60 : undefined }
    },
    onDeath(_state, view) {
      view.fall()
      playArcadeSound('fall')
    },
    release() {
      keys.current = []
      pointers.current.clear()
    },
    onStart: level,
    showBest: (view, best) => view.setBest(best),
    onFinished,
  })

  // Keys: left/right or A/D steer (and start); space, Enter or up start.
  useEffect(() => {
    const onDown = (event: KeyboardEvent) => {
      if (keyBelongsToPage(event)) return
      const side = LEFT_CODES.has(event.code) ? -1 : RIGHT_CODES.has(event.code) ? 1 : 0
      if (side) {
        event.preventDefault()
        if (event.repeat) return
        keys.current = [...keys.current.filter((k) => k.code !== event.code), { code: event.code, side }]
        if (screenRef.current === 'ready') press()
      } else if (JUMP_CODES.has(event.code)) {
        event.preventDefault()
        if (!event.repeat) press()
      }
    }
    const onUp = (event: KeyboardEvent) => {
      keys.current = keys.current.filter((k) => k.code !== event.code)
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
    }
  }, [press, screenRef])

  // Touch and mouse: a press starts the run; holding the left or right half steers that way.
  const onPointerDown = useCallback(
    (event: React.PointerEvent) => {
      if (press() || screenRef.current === 'resuming') pointers.current.set(event.pointerId, sideOf(event))
    },
    [press, screenRef],
  )
  const onPointerMove = useCallback((event: React.PointerEvent) => {
    if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, sideOf(event))
  }, [])
  const onPointerUp = useCallback((event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId)
  }, [])

  return (
    <ArcadeFrame
      {...frame}
      field={FIELD_W / FIELD_H}
      readyAction={touch ? 'Tap to hop' : 'Press space to hop'}
      readyAt="high"
      readyHint={
        touch
          ? `Tilt your phone to steer, or hold either side of the screen.${portrait ? '' : ' Hold your phone upright for a bigger view.'}`
          : 'Left and right arrows (or A and D) to steer. Click and hold a side works too.'
      }
      readyExtra={
        mustAsk && (
          <button type="button" onClick={ask} className={READY_PILL}>
            <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            Turn on tilt steering
          </button>
        )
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
              <ArrowLeft className="h-4 w-4" />
              Hold to go left
            </>
          }
          right={
            <>
              Hold to go right
              <ArrowRight className="h-4 w-4" />
            </>
          }
        />
      )}
    </ArcadeFrame>
  )
}

export default VentHopperGame
