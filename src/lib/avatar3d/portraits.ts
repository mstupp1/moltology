/**
 * Stills for every small picture of a character: avatars, creator option cards and gear icons.
 * A page can show dozens of them, and a browser allows only a handful of live 3D canvases, so
 * one hidden stage draws each picture once and hands back an image. Results are kept, so the same
 * picture is never drawn twice.
 */
import { getEquipmentVisual } from '../avatar/equipment'
import type { Avatar3DLook } from './look'
import { withLoftDetail } from './loft'
import { homeFraming, STAGE_FOV } from './camera'
import { createStage, stageGirth, type Stage } from './stage'

/** This browser would not start 3D at all, as opposed to one character failing to draw. */
export class Avatar3DUnavailable extends Error {
  constructor(cause: unknown) {
    super('3D is not available in this browser', { cause })
    this.name = 'Avatar3DUnavailable'
  }
}

/**
 * What a still shows: the head and shoulders, the whole figure, or a close-up on one gear slot
 * (`gear:head`, `gear:claws-1`, ...), turned the way the creator camera turns to show it.
 */
export type StillShot = 'portrait' | 'full' | 'stage' | `gear:${string}`

/**
 * Gear icons turn the mannequin so the piece is in full view: claws are seen from the outside with
 * room for a held weapon, and a belt is seen closer than the body camera goes.
 */
const ICON_VIEW: Record<string, { yaw: number; zoom: number }> = {
  face: { yaw: 0.25, zoom: 1.05 },
  'claws-1': { yaw: 1.3, zoom: 1.15 },
  'claws-2': { yaw: -1.3, zoom: 1.15 },
  belt: { yaw: 0.35, zoom: 0.75 },
}

const KEEP = 160
const SUPERSAMPLE = 2
let downscaleCanvas: HTMLCanvasElement | null = null

/** The picture on a canvas, smoothly scaled down to `px` square, as a WebP (or PNG). */
function downscale(source: HTMLCanvasElement, px: number, format: 'webp' | 'png' = 'webp'): string {
  const mime = format === 'png' ? 'image/png' : 'image/webp'
  if (!downscaleCanvas) downscaleCanvas = document.createElement('canvas')
  if (downscaleCanvas.width !== px || downscaleCanvas.height !== px) downscaleCanvas.width = downscaleCanvas.height = px
  const ctx = downscaleCanvas.getContext('2d')
  if (!ctx) return format === 'png' ? source.toDataURL('image/png') : source.toDataURL('image/webp', 0.9)
  ctx.clearRect(0, 0, px, px)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, px, px)
  return format === 'png' ? downscaleCanvas.toDataURL(mime) : downscaleCanvas.toDataURL(mime, 0.9)
}

function bakeForSize(px: number) {
  if (px <= 128) return { directions: 12, size: 128 }
  if (px <= 256) return { directions: 16, size: 192 }
  return { directions: 20, size: 256 }
}
const cache = new Map<string, string>()
let studio: { stage: Stage; canvas: HTMLCanvasElement; detail: number } | null = null

/** What a still shows of a look: the idle temperament never does, and portraits/stage cards hold rest pose. */
function shown(look: Avatar3DLook, shot: StillShot): Avatar3DLook {
  const { temperament: _idle, ...rest } = look
  return shot === 'portrait' || shot === 'stage' ? { ...rest, pose: 'rest' } : rest
}

export function stillKey(look: Avatar3DLook, px: number, shot: StillShot = 'portrait'): string {
  return `${shot}|${px}|${JSON.stringify({ ...shown(look, shot), palette: look.palette.id })}`
}

export function cachedStill(look: Avatar3DLook, px: number, shot: StillShot = 'portrait'): string | undefined {
  return cache.get(stillKey(look, px, shot))
}

function stageFor(framing: 'portrait' | 'full', px: number): NonNullable<typeof studio> {
  if (!studio) {
    const canvas = document.createElement('canvas')
    let stage: Stage
    try {
      stage = createStage(canvas, {
        reducedMotion: true,
        preserveDrawingBuffer: true,
        pixelRatio: 1,
        framing,
        manual: true,
        // Soft cast shadows give small pictures their depth; one draw of them costs very little.
        quality: 'low',
        // A picture this small shows only the broad creases, so a quick bake is plenty.
        bake: { directions: 20, size: 256 },
        // Start again with a fresh canvas the next time a picture is asked for.
        onContextLost: () => {
          studio = null
        },
      })
    } catch (cause) {
      throw new Avatar3DUnavailable(cause)
    }
    studio = { stage, canvas, detail: 0 }
  }
  studio.stage.setFraming(framing)
  if (studio.canvas.width !== px || studio.canvas.height !== px) {
    studio.canvas.width = studio.canvas.height = px
    studio.stage.resize()
  }
  return studio
}

/** Draw a still. Synchronous and fairly heavy: call it from a queue, not a render. */
export function renderStill(look: Avatar3DLook, px: number, shot: StillShot = 'portrait', format: 'webp' | 'png' = 'webp'): string {
  const key = format === 'webp' ? stillKey(look, px, shot) : `${format}|${stillKey(look, px, shot)}`
  const hit = cache.get(key)
  if (hit) return hit
  // Drawn at twice the size and scaled down, which gives cleaner edges than antialiasing alone.
  const drawn = Math.min(px * SUPERSAMPLE, 512)
  const entry = stageFor(shot === 'portrait' ? 'portrait' : 'full', drawn)
  const { stage } = entry
  // A small picture cannot show fine tessellation, so it is built from coarser meshes: much quicker.
  // A look that differs from the last one only in colour is repainted, not rebuilt.
  const detail = px <= 128 ? 0.7 : 0.9
  withLoftDetail(detail, () => stage.setLook(shown(look, shot), entry.detail !== detail, bakeForSize(px)))
  entry.detail = detail
  stage.setCamera({ zoom: 1, tilt: 0, pan: 0, lift: 0, cut: true })
  if (shot === 'stage') {
    stage.focus(null)
    const curHome = homeFraming(stage.character()?.height ?? 1.8, 1, STAGE_FOV)
    curHome.dist *= stageGirth(look)
    const refHeight = (look.race === 'crab' ? 1.88 : 2.12) * look.heightScale
    const refHome = homeFraming(refHeight, 1, STAGE_FOV)
    const refDist = refHome.dist * stageGirth({ race: look.race, stage: 4 }) * 1.12
    const refLookY = 1.02 * look.heightScale
    stage.setCamera({
      zoom: Math.min(1, curHome.dist / refDist),
      lift: refLookY - curHome.lookY,
      cut: true,
    })
    stage.setYaw(0.18)
  } else {
    const slot = shot.startsWith('gear:') ? shot.slice(5) : null
    // Handheld props use their own bounds. Turn gauntlets to show the decorated face.
    let view = slot ? ICON_VIEW[slot] : undefined
    if (slot === 'legs' && look.equipment?.legs) {
      const shoes = getEquipmentVisual(look.equipment.legs.visualKey)?.shape === 'shoes'
      view = { yaw: shoes ? 0.67 : 0.41, zoom: shoes ? 0.848 : 0.91 }
    }
    if (slot === 'face' && look.equipment?.face) {
      const type = getEquipmentVisual(look.equipment.face.visualKey)?.faceGear
      if (type === 'headset' || type === 'headset_mic') view = { yaw: -0.45, zoom: 1 }
    }
    if (slot === 'claws-1' || slot === 'claws-2') {
      const piece = getEquipmentVisual(look.equipment?.[slot]?.visualKey ?? '')
      if (piece?.shape === 'held-prop' || piece?.shape === 'hammer') view = undefined
      if (piece?.shape === 'gauntlet') view = { yaw: slot === 'claws-1' ? 0.22 : -0.22, zoom: 1.02 }
    }
    // Neckwear shares the belt slot, but the waist crop cuts off the collar
    // and the ends of a scarf. Centre the whole drape on the torso.
    const motif = slot === 'belt' && look.equipment?.belt ? getEquipmentVisual(look.equipment.belt.visualKey)?.motif : undefined
    const neckwear = motif === 'scarf' || motif === 'stole' || motif === 'lanyard'
    const cut = slot === 'carapace' && look.equipment?.carapace ? getEquipmentVisual(look.equipment.carapace.visualKey)?.motif : undefined
    const long = cut === 'robe' || cut === 'coat' || motif === 'cape'
    const focus = long ? 'belt' : neckwear ? 'carapace' : slot
    if (long) view = { yaw: motif === 'cape' ? 2.81 : 0.28, zoom: 1.56 }
    if (cut === 'turkey') view = { yaw: 0.34, zoom: 1.38 }
    if (neckwear) view = { yaw: 0.15, zoom: 0.84 }
    stage.focus(focus, view?.zoom)
    const close = focus ? stage.character()?.focusOf(focus) : null
    stage.setYaw(close ? (view?.yaw ?? close.yaw) : 0)
  }
  stage.renderStill(0)
  const url =
    drawn === px
      ? format === 'png'
        ? entry.canvas.toDataURL('image/png')
        : stage.snapshot()
      : downscale(entry.canvas, px, format)
  cache.set(key, url)
  if (cache.size > KEEP) cache.delete(cache.keys().next().value as string)
  return url
}

/** A head-and-shoulders still. */
export function renderPortrait(look: Avatar3DLook, px: number): string {
  return renderStill(look, px, 'portrait')
}

export function disposePortraits(): void {
  studio?.stage.dispose()
  studio = null
  cache.clear()
}
