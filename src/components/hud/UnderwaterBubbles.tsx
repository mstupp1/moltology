import React, { useEffect, useRef } from 'react'
import { getAssetUrl } from '@/lib/assets'

/**
 * Bubbles for the in-app underwater scene.
 *
 * Each bubble is a small image that the browser's compositor slides upward on the
 * graphics card (Web Animations on transform and opacity only). Nothing runs per
 * frame on the main thread: JavaScript only picks a new start point once each time
 * a bubble finishes rising (every 8 to 25 seconds). Most bubbles rise in streams from
 * the glowing seabed fissures and canyon floor in the painting, far ones are softer
 * and dimmer, and each rise catches surface light dynamically as it enters the shafts.
 */

export interface UnderwaterBubblesProps {
  bubbleCount?: number
  className?: string
  /** Renders nothing when true. */
  disabled?: boolean
  /**
   * Holds every bubble where it is while the scene is hidden behind an opaque page or a
   * full-screen overlay. Resumes where it left off.
   */
  paused?: boolean
}

/**
 * Where bubbles come from, in the painting's own coordinates (0..1). The scene image
 * is drawn with background-size: cover, centred, so these map the same way.
 */
export const SCENE_IMAGE_SIZE = { width: 1672, height: 941 }
export const BUBBLE_VENTS = [
  { x: 0.15, y: 0.89, weight: 1.4 }, // lower-left glowing fissure
  { x: 0.34, y: 0.93, weight: 2.2 }, // left canyon seam
  { x: 0.5, y: 0.97, weight: 1.4 }, // central abyssal trench
  { x: 0.65, y: 0.88, weight: 2.2 }, // right canyon seam
  { x: 0.86, y: 0.92, weight: 1.4 }, // lower-right glowing fissure
]
const VENT_SHARE = 0.68

/**
 * Bubble sprites. The glass bubble comes pre-lit three ways (scripts/brand/bake-bubble-light.mjs):
 * `glassLit` in the light shafts, `glass` in open water, `glassShade` at the dark edges.
 */
export const BUBBLE_SPRITES = {
  glass: '/images/bubbles/glass.webp?v=3',
  glassLit: '/images/bubbles/glass-lit.webp?v=3',
  glassShade: '/images/bubbles/glass-shade.webp?v=3',
  soft: '/images/bubbles/glass-soft.webp?v=3',
  bead: '/images/bubbles/bead.webp?v=3',
} as const

/** Maps a point in the painting to the screen, matching background-size: cover. */
export function mapScenePoint(u: number, v: number, width: number, height: number): [number, number] {
  const scale = Math.max(width / SCENE_IMAGE_SIZE.width, height / SCENE_IMAGE_SIZE.height)
  const drawnW = SCENE_IMAGE_SIZE.width * scale
  const drawnH = SCENE_IMAGE_SIZE.height * scale
  return [(width - drawnW) / 2 + u * drawnW, (height - drawnH) / 2 + v * drawnH]
}

/** How much surface light reaches a point: strongest in the shafts at the top centre. */
export function sceneLightAt(x: number, y: number, width: number, height: number): number {
  const dx = x / Math.max(width, 1) - 0.5
  const across = Math.exp(-(dx * dx) / 0.06)
  const down = 1 - Math.min(1, Math.max(0, y / Math.max(height, 1))) * 0.7
  return across * down
}

// ---------------------------------------------------------------------------
// BUBBLE BUDGET
// ---------------------------------------------------------------------------
// Phones get fewer bubbles than desktop, and low-power or data-saver phones fewer again.

export interface BubbleDeviceHints {
  viewportWidth: number
  saveData?: boolean
  hardwareConcurrency?: number
  deviceMemory?: number
}

const PHONE_MAX_WIDTH = 768
const PHONE_BUBBLES = 16
const LOW_POWER_PHONE_BUBBLES = 10

export function isLowPowerDevice(hints: BubbleDeviceHints): boolean {
  return (
    hints.saveData === true ||
    (hints.hardwareConcurrency ?? 8) <= 4 ||
    (hints.deviceMemory ?? 8) <= 4
  )
}

export function pickBubbleCount(bubbleCount: number, hints: BubbleDeviceHints): number {
  if (hints.viewportWidth >= PHONE_MAX_WIDTH) return bubbleCount
  return Math.min(bubbleCount, isLowPowerDevice(hints) ? LOW_POWER_PHONE_BUBBLES : PHONE_BUBBLES)
}

export function readDeviceHints(): BubbleDeviceHints {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number }
  return {
    viewportWidth: window.innerWidth,
    saveData: nav.connection?.saveData,
    hardwareConcurrency: nav.hardwareConcurrency,
    deviceMemory: nav.deviceMemory,
  }
}

// ---------------------------------------------------------------------------
// ONE RISE
// ---------------------------------------------------------------------------

export interface BubbleRise {
  /** Start centre, in px from the top left of the scene. */
  x: number
  y: number
  /** Depth from far (0) to near (1). */
  z: number
  /** Scene dimensions for sampling light along the rise path. */
  width: number
  height: number
  /** Mirror specular highlights horizontally when left of the central sunbeams. */
  flipX: boolean
  /** Slight oblate widening for larger rising bubbles. */
  oblate: number
  /** Diameter in px. */
  size: number
  sprite: keyof typeof BUBBLE_SPRITES
  /** Peak opacity while rising. */
  opacity: number
  /** Distance travelled upward, in px. */
  distance: number
  durationMs: number
  /** Side-to-side sway, in px each way, and how long one sway takes. */
  sway: number
  swayMs: number
}

/** Picks where a bubble starts, how big it is and how it rises. Pure, given a random source. */
export function planBubbleRise(width: number, height: number, random: () => number = Math.random): BubbleRise {
  const phone = width < PHONE_MAX_WIDTH
  let x = 0
  let y = 0
  let z = 0 // depth: 0 far .. 1 near
  if (random() < VENT_SHARE) {
    const totalWeight = BUBBLE_VENTS.reduce((sum, vent) => sum + vent.weight, 0)
    let pick = random() * totalWeight
    let vent = BUBBLE_VENTS[0]
    for (const candidate of BUBBLE_VENTS) {
      pick -= candidate.weight
      if (pick <= 0) {
        vent = candidate
        break
      }
    }
    ;[x, y] = mapScenePoint(vent.x, vent.y, width, height)
    x += (random() - 0.5) * 24
    z = 0.2 + random() * 0.45 // vents sit in the middle distance
  }
  // Cover-cropping can put outer fissures outside a phone. Spend those
  // rises in open water instead of piling every stream on the central trench.
  if (x < 12 || x > width - 12 || y <= 0 || y > height) {
    const margin = Math.min(width / 4, 26)
    x = margin + random() * (width - 2 * margin)
    y = height + 30
    z = random()
  }

  // Biased toward fine ocean-scale streams with fewer medium and soft foreground bubbles.
  const roll = random()
  const diameter = roll < 0.48 ? 8 + random() * 10 : roll < 0.88 ? 18 + random() * 20 : 38 + random() * 18
  const size = Math.max(7, diameter * (0.64 + z * 0.44) * (phone ? 0.78 : 1))

  const light = sceneLightAt(x, y * 0.5, width, height)
  // Pick the base light tint for the bubble's column; per-frame intensity still tracks the shaft overhead.
  const glass: BubbleRise['sprite'] = light > 0.48 ? 'glassLit' : light < 0.12 ? 'glassShade' : 'glass'
  const sprite: BubbleRise['sprite'] = size < 14 ? 'bead' : z < 0.25 || size > 46 ? 'soft' : glass
  const opacity = Math.min(0.85, 0.34 + z * 0.28 + light * 0.44)
  const speed = (29 + size * 0.82 + random() * 14) * (0.67 + z * 0.5) // px per second
  const distance = y + size + 20

  return {
    x,
    y,
    z,
    width,
    height,
    flipX: x < width / 2,
    oblate: Math.min(0.06, Math.max(0, (size - 16) / 420)),
    size,
    sprite,
    opacity,
    distance,
    durationMs: (distance / speed) * 1000,
    sway: 3 + z * 5 + size * 0.065,
    swayMs: 3200 + random() * 2600,
  }
}

/** Sample a slow cross-current, wobble, and vertical shaft brightness once per rise.
 * The compositor interpolates the whole path on the image, with no second layer or frame loop. */
export function bubbleKeyframes(plan: BubbleRise, phase: number): Keyframe[] {
  const { x, y, z, width, height, flipX, oblate, size, sway, durationMs, swayMs, distance, opacity } = plan
  const cycles = durationMs / swayMs
  const steps = Math.min(48, Math.max(12, Math.ceil(cycles * 8)))
  const fade = Math.min(0.22, (size + 60) / distance)
  const dir = flipX ? -1 : 1
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const wave = Math.sin(phase + t * cycles * 2 * Math.PI)
    const drift = Math.sin(phase + t * 4) - Math.sin(phase)
    const dx = sway * (wave + drift * 1.6)
    const dy = -distance * t
    const scale = 0.85 + 0.15 * t
    const squash = wave * Math.min(0.043, size / 1200)
    const sx = dir * (scale + oblate + squash)
    const sy = scale - oblate - squash
    const localLight = sceneLightAt(x + dx, y + dy, width, height)
    const lightFactor = Math.min(1, 0.48 + z * 0.2 + localLight * 0.78)
    const envelope = Math.min(1, t / 0.1, (1 - t) / fade)
    return {
      transform: `translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0) scale(${sx.toFixed(3)},${sy.toFixed(3)})`,
      opacity: Number((opacity * lightFactor * envelope).toFixed(4)),
    }
  })
}

interface BubbleNode {
  img: HTMLImageElement
  rise?: Animation
}

function stop(node: BubbleNode) {
  if (!node.rise) return
  node.rise.onfinish = null
  node.rise.cancel()
  node.rise = undefined
}

export function UnderwaterBubbles({
  bubbleCount = 32,
  className = 'absolute inset-0 pointer-events-none z-0',
  disabled = false,
  paused = false,
}: UnderwaterBubblesProps) {
  const layerRef = useRef<HTMLDivElement | null>(null)
  const nodesRef = useRef<BubbleNode[]>([])
  const pausedRef = useRef(paused)

  useEffect(() => {
    pausedRef.current = paused
    const syncPlayback = () => {
      for (const node of nodesRef.current) {
        if (paused || document.hidden) node.rise?.pause()
        else node.rise?.play()
      }
    }
    syncPlayback()
    document.addEventListener('visibilitychange', syncPlayback)
    return () => document.removeEventListener('visibilitychange', syncPlayback)
  }, [paused])

  useEffect(() => {
    if (disabled) return
    const layer = layerRef.current
    if (!layer || typeof layer.animate !== 'function') return

    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const nodes = nodesRef.current
    let width: number
    let height: number

    const launch = (node: BubbleNode, progress = 0) => {
      stop(node)
      const plan = planBubbleRise(width, height)
      const { img } = node
      img.style.width = img.style.height = `${plan.size.toFixed(1)}px`
      img.style.left = `${(plan.x - plan.size / 2).toFixed(1)}px`
      img.style.top = `${(plan.y - plan.size / 2).toFixed(1)}px`
      const src = getAssetUrl(BUBBLE_SPRITES[plan.sprite])
      if (img.getAttribute('src') !== src) img.src = src
      if (motion?.matches) {
        const dy = (1 - progress) * Math.min(plan.y, height) - plan.y
        const restY = plan.y + dy
        const localLight = sceneLightAt(plan.x, restY, width, height)
        const lightFactor = Math.min(1, 0.48 + plan.z * 0.2 + localLight * 0.78)
        img.style.opacity = String(plan.opacity * lightFactor)
        img.style.transform = `translateY(${dy.toFixed(1)}px) scale(${plan.flipX ? -1 : 1},1)`
        return
      }
      img.style.opacity = ''
      img.style.transform = ''
      node.rise = img.animate(bubbleKeyframes(plan, Math.random() * Math.PI * 2), {
        duration: plan.durationMs,
        fill: 'both',
      })
      if (progress) node.rise.currentTime = progress * plan.durationMs
      node.rise.onfinish = () => launch(node)
      if (pausedRef.current || document.hidden) node.rise.pause()
    }

    const populate = () => {
      width = layer.clientWidth || window.innerWidth
      height = layer.clientHeight || window.innerHeight
      const count = pickBubbleCount(bubbleCount, readDeviceHints())
      while (nodes.length && nodes.length > count) {
        const node = nodes.pop()!
        stop(node)
        node.img.remove()
      }
      while (nodes.length < count) {
        const img = document.createElement('img')
        img.className = 'scene-bubble'
        img.alt = ''
        img.decoding = 'async'
        img.draggable = false
        layer.appendChild(img)
        nodes.push({ img })
      }
      // Stagger the first wave so even a ten-bubble phone fills the scene.
      nodes.forEach((node, i) => launch(node, 0.06 + 0.82 * (i + Math.random()) / nodes.length))
    }
    populate()
    motion?.addEventListener('change', populate)
    let resizeTimeout: ReturnType<typeof setTimeout>
    const handleResize = () => {
      clearTimeout(resizeTimeout)
      resizeTimeout = setTimeout(populate, 150)
    }
    window.addEventListener('resize', handleResize, { passive: true })

    return () => {
      clearTimeout(resizeTimeout)
      window.removeEventListener('resize', handleResize)
      motion?.removeEventListener('change', populate)
      for (const node of nodes) {
        stop(node)
        node.img.remove()
      }
      nodes.length = 0
    }
  }, [bubbleCount, disabled])

  if (disabled) return null

  return <div ref={layerRef} className={`scene-bubbles ${className}`} aria-hidden="true" data-testid="underwater-bubbles" />
}
