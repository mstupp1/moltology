import React, { useEffect } from 'react'
import { getAssetUrl } from '@/lib/assets'
import { createRiptide, FIELD_H, FIELD_W, stepRiptide, type RiptideState } from '@/lib/arcade/riptide-sim'
import type { RiptideScene } from '@/lib/arcade/riptide-scene'
import { playArcadeSound } from '@/lib/arcade/sound'
import { ArcadeFrame, JUMP_CODES, keyBelongsToPage, useTouchScreen } from './ArcadeShell'
import { useArcadeGame, type ArcadeGameSpec } from './useArcadeGame'

const SPEC: ArcadeGameSpec<RiptideState, RiptideScene> = {
  game: 'riptide',
  create: createRiptide,
  loadScene: async (canvas, options) => {
    const { createRiptideScene } = await import('@/lib/arcade/riptide-scene')
    return createRiptideScene(canvas, {
      ...options,
      art: {
        backdrop: getAssetUrl('images/arcade/v1/riptide-backdrop.jpg'),
        rock: getAssetUrl('textures/arcade/v1/rock.webp'),
        sand: getAssetUrl('textures/arcade/v1/sand.webp'),
        rust: getAssetUrl('textures/arcade/v1/rust.webp'),
      },
    })
  },
  step(state, dt, pressed, view) {
    const events = stepRiptide(state, dt, pressed)
    if (events.kicked) {
      view.kick()
      playArcadeSound('kick')
    }
    const milestone = events.scored && state.score % 10 === 0
    if (events.scored) {
      view.point()
      if (!milestone) playArcadeSound('point', (state.score % 10) - 1)
    }
    return { died: events.died, milestone }
  },
  onDeath(_state, view) {
    view.crash()
    playArcadeSound('crash')
  },
  showBest: (view, best) => view.setBest(best),
}

/**
 * Riptide: the player's own character swims a reef current, kicking up through gaps between rock,
 * reef and old pipe. A fixed 3:4 window on every screen, so no one sees further ahead.
 */
export function RiptideGame({ onFinished }: { onFinished?: () => void }) {
  const { touch } = useTouchScreen()
  const { frame, press } = useArcadeGame({ ...SPEC, onFinished })

  // Space, up arrow, W or Enter kick; the page does not scroll while playing.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!JUMP_CODES.has(event.code) || keyBelongsToPage(event)) return
      event.preventDefault()
      if (!event.repeat) press()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [press])

  return (
    <ArcadeFrame
      {...frame}
      field={FIELD_W / FIELD_H}
      readyAction="Tap to swim"
      resultsAt="high"
      readyHint={touch ? 'Each tap swims up. Hit anything and the run ends.' : 'Space or click to swim up. Hit anything and the run ends.'}
      onPointerDown={press}
    />
  )
}

export default RiptideGame
