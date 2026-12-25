/**
 * Image textures for the shell: a tiling micro-surface (pores, granules, growth ridges) and the
 * hand-drawn marking masks. They are greyscale data, tinted in the shader with the member's own
 * colours, and sampled from each point's rest position (triplanar), so they need no UVs.
 *
 * Height tiles (the shell detail, gear surfaces and the engraving) are repacked on arrival with
 * their slope beside the height (see `withSlopes`), so the shader can light the bumps from the
 * surface itself rather than from neighbouring screen pixels, which made the detail crawl as the
 * character moved.
 *
 * Every texture starts as a neutral 1x1 placeholder and is swapped in when it arrives, so a live
 * stage never waits for it. Stills call `preloadTextures` first so the picture is final.
 * Files live in the asset bucket under textures/avatar3d/v<N>/ (made and published by
 * `npm run avatar:textures`).
 */
import { DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, TextureLoader, type Texture } from 'three'
import { getEquipmentVisual } from '../avatar/equipment'
import type { ShellMarking } from '../avatar/traits'
import { getAssetUrl } from '../assets'
import { parseVariantKey } from '../gear-variants'

/** Markings drawn from an image mask instead of in the shader. */
export const TEXTURE_MARKINGS = ['lace', 'tide', 'camo', 'scales', 'rosettes', 'flames', 'honeycomb', 'barnacles', 'ripple', 'constellation', 'marble'] as const satisfies readonly ShellMarking[]
export type TextureMarking = (typeof TEXTURE_MARKINGS)[number]

/** Gear surfaces with their own height tile (gear-<surface>.webp). */
export const GEAR_SURFACES = ['metal', 'cloth', 'leather', 'coral', 'bone', 'knit', 'denim', 'velvet', 'fleece', 'nylon'] as const
export type GearSurface = (typeof GEAR_SURFACES)[number]

export const isTextureMarking = (m: ShellMarking | undefined): m is TextureMarking => (TEXTURE_MARKINGS as readonly string[]).includes(m ?? '')

/** Bump when a texture file changes, and publish the new set under the new folder. */
export const TEXTURE_VERSION = 1
export const TEXTURE_PREFIX = `textures/avatar3d/v${TEXTURE_VERSION}`

declare global {
  // Pages with no site to fetch from (the content renderer) hand the files in as data URLs.
  var __avatar3dTextures: Record<string, string> | undefined
}

function placeholder(r: number, g: number, b: number): DataTexture {
  const t = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1)
  t.needsUpdate = true
  return t
}

/**
 * 1 for a packed height tile (its G and B channels hold the slope), 0 for anything else, which
 * then reads as flat. The shader multiplies the slope channels by it.
 */
export const slopeOn = (t: Texture): number => (t.userData?.sloped ? 1 : 0)

/** Height tiles: repacked with their slope when they arrive. */
const SLOPED = (name: string) => name === 'shell-detail' || name.startsWith('gear-')

/**
 * Repack a greyscale height tile as R = height, G and B = its slope across and up the tile (height
 * per whole tile). Each mip level gets the slope of its own, blurrier height, so bumps fade out
 * smoothly with distance instead of sparkling. Stored as half floats: the slopes that show at a
 * distance are tiny next to the texel-sharp ones up close, and 8 bits lost them to banding.
 */
export function withSlopes(image: CanvasImageSource & { width: number; height: number }): DataTexture | null {
  if (!image.width || !image.height) return null
  // A whole mip chain needs a power-of-two size.
  const size = 2 ** Math.floor(Math.log2(Math.min(image.width, image.height)))
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(image, 0, 0, size, size)
  return packSlopes(ctx.getImageData(0, 0, size, size).data, size)
}

const _f32 = new Float32Array(1)
const _u32 = new Uint32Array(_f32.buffer)

/** Fast float32 → IEEE-754 half-float (matches Three.js DataUtils.toHalfFloat without lookup overhead). */
function toHalfFloat(val: number): number {
  _f32[0] = val
  const x = _u32[0]
  const sign = (x >>> 16) & 0x8000
  let exp = ((x >>> 23) & 0xff) - 112
  let mant = x & 0x7fffff
  if (exp <= 0) {
    if (exp < -10) return sign
    mant |= 0x800000
    const shift = 14 - exp
    const half = mant >>> shift
    return sign | half
  }
  if (exp >= 31) return sign | 0x7c00 | (mant ? 0x0200 : 0)
  return sign | (exp << 10) | ((mant + 0x1000) >>> 13)
}

const HALF_ONE = toHalfFloat(1)

/** One level: RGBA half floats from a square height grid, rows bottom first. */
function slopeLevel(height: Float32Array, n: number): Uint16Array {
  const out = new Uint16Array(n * n * 4)
  const halfN = n * 0.5
  for (let y = 0; y < n; y++) {
    const row = y * n
    const up = (y + 1 === n ? 0 : y + 1) * n
    const down = (y === 0 ? n - 1 : y - 1) * n
    // Left edge (x = 0)
    if (n > 0) {
      const i = row
      out[i * 4] = toHalfFloat(height[i])
      out[i * 4 + 1] = toHalfFloat((height[row + (n > 1 ? 1 : 0)] - height[row + n - 1]) * halfN)
      out[i * 4 + 2] = toHalfFloat((height[up] - height[down]) * halfN)
      out[i * 4 + 3] = HALF_ONE
    }
    // Interior pixels (no modulo)
    for (let x = 1; x < n - 1; x++) {
      const i = row + x
      out[i * 4] = toHalfFloat(height[i])
      out[i * 4 + 1] = toHalfFloat((height[i + 1] - height[i - 1]) * halfN)
      out[i * 4 + 2] = toHalfFloat((height[up + x] - height[down + x]) * halfN)
      out[i * 4 + 3] = HALF_ONE
    }
    // Right edge (x = n - 1)
    if (n > 1) {
      const x = n - 1
      const i = row + x
      out[i * 4] = toHalfFloat(height[i])
      out[i * 4 + 1] = toHalfFloat((height[row] - height[i - 1]) * halfN)
      out[i * 4 + 2] = toHalfFloat((height[up + x] - height[down + x]) * halfN)
      out[i * 4 + 3] = HALF_ONE
    }
  }
  return out
}

/** `withSlopes` on raw RGBA rows of a square power-of-two tile (top row first), split out for tests. */
export function packSlopes(src: Uint8ClampedArray | Uint8Array, size: number): DataTexture {
  // Rows bottom first, as an image texture is drawn (flipY), so the tile sits where it did before.
  let height = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x] = src[((size - 1 - y) * size + x) * 4] / 255
  const mipmaps: { data: Uint16Array; width: number; height: number }[] = []
  for (let n = size; n >= 1; n /= 2) {
    mipmaps.push({ data: slopeLevel(height, n), width: n, height: n })
    if (n === 1) break
    const half = n / 2
    const next = new Float32Array(half * half)
    for (let y = 0; y < half; y++)
      for (let x = 0; x < half; x++) {
        const a = 2 * y * n + 2 * x
        next[y * half + x] = (height[a] + height[a + 1] + height[a + n] + height[a + n + 1]) / 4
      }
    height = next
  }
  const t = new DataTexture(mipmaps[0].data, size, size, RGBAFormat, HalfFloatType)
  t.mipmaps = mipmaps as unknown as DataTexture['mipmaps']
  t.colorSpace = NoColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = false
  t.anisotropy = 4
  t.userData.sloped = true
  t.needsUpdate = true
  return t
}

/** Flat surface: mid height, no slope. */
export const FLAT_DETAIL = placeholder(128, 128, 128)
/** No marking. */
export const NO_MARK = placeholder(0, 0, 0)

const cache = new Map<string, Texture>()
const loaded = new Set<string>()
const waiters = new Map<string, ((t: Texture) => void)[]>()
const inflight = new Map<string, Promise<void>>()

const CLOTH_SURFACES: readonly GearSurface[] = ['cloth', 'knit', 'denim', 'velvet', 'fleece', 'nylon']

function small(): boolean {
  if (typeof matchMedia !== 'function') return false
  return matchMedia('(max-width: 767px)').matches || matchMedia('(pointer: coarse)').matches
}

function source(name: string, useSmall = false): string {
  const handed = globalThis.__avatar3dTextures?.[name]
  if (handed) return handed
  return getAssetUrl(`${TEXTURE_PREFIX}/${name}${useSmall || small() ? '-sm' : ''}.webp`)
}

/**
 * The texture, or the placeholder until it has arrived. `onLoad` runs once the real one is in, for
 * whoever has to swap it in.
 */
function texture(name: string, fallback: Texture, onLoad?: (t: Texture) => void, useSmall = false): Texture {
  const hit = cache.get(name)
  if (hit) {
    if (!loaded.has(name) && onLoad) waiters.get(name)?.push(onLoad)
    return hit
  }
  if (typeof document === 'undefined') return fallback
  cache.set(name, fallback)
  waiters.set(name, onLoad ? [onLoad] : [])
  const load = new TextureLoader()
    .loadAsync(source(name, useSmall))
    .then((loadedTexture) => {
      let t: Texture = loadedTexture
      if (SLOPED(name)) {
        const packed = withSlopes(loadedTexture.image as CanvasImageSource & { width: number; height: number })
        if (packed) {
          loadedTexture.dispose()
          t = packed
        }
      }
      t.colorSpace = NoColorSpace
      t.wrapS = t.wrapT = RepeatWrapping
      t.minFilter = LinearMipmapLinearFilter
      t.anisotropy = 4
      cache.set(name, t)
      loaded.add(name)
      for (const swap of waiters.get(name) ?? []) swap(t)
      waiters.delete(name)
    })
    .catch(() => {
      // Missing or blocked: the shell keeps its coded surface.
    })
    .finally(() => inflight.delete(name))
  inflight.set(name, load)
  return fallback
}

/** Shared by every shell material, so the detail tile is swapped in once for all of them. */
export const detailUniform = { value: FLAT_DETAIL as Texture }
export const detailOnUniform = { value: 0 }
/** 1 once the detail tile in use is a packed one (see `slopeOn`). */
export const detailSlopeUniform = { value: 0 }

export function shellDetail(useSmall = false): void {
  if (detailOnUniform.value) return
  const t = texture('shell-detail', FLAT_DETAIL, (real) => {
    detailUniform.value = real
    detailSlopeUniform.value = slopeOn(real)
    detailOnUniform.value = 1
  }, useSmall)
  if (t !== FLAT_DETAIL) {
    detailUniform.value = t
    detailSlopeUniform.value = slopeOn(t)
    detailOnUniform.value = 1
  }
}

/** The mask for a marking; `onLoad` swaps it in when it arrives later. */
export function markingMask(marking: TextureMarking, onLoad: (t: Texture) => void, useSmall = false): Texture {
  return texture(`marking-${marking}`, NO_MARK, onLoad, useSmall)
}

/** A gear material's height tile; `onLoad` swaps it in when it arrives later. */
export function gearTile(surface: GearSurface, onLoad: (t: Texture) => void, useSmall = false): Texture {
  return texture(`gear-${surface}`, FLAT_DETAIL, onLoad, useSmall)
}

/** The engraving shown on rare and better gear. */
export function engravingMask(onLoad: (t: Texture) => void, useSmall = false): Texture {
  return texture('gear-engraving', NO_MARK, onLoad, useSmall)
}

/** Collects the exact gear texture keys and engraving flag required by this look's equipment. */
export function requiredGearTextures(look: {
  equipment?: Record<string, { visualKey?: string } | undefined>
  accessory?: string
}): { surfaces: GearSurface[]; engraving: boolean } {
  const surfaces = new Set<GearSurface>()
  let engraving = false
  if (look.accessory && look.accessory !== 'none') {
    surfaces.add('metal')
    surfaces.add('cloth')
    surfaces.add('knit')
  }
  for (const item of Object.values(look.equipment ?? {})) {
    const key = item?.visualKey
    if (!key) continue
    const visual = getEquipmentVisual(key)
    if (!visual) continue
    surfaces.add(visual.surface)
    const rarity = parseVariantKey(visual.key).rarity
    if (rarity === 'rare' || rarity === 'epic' || rarity === 'legendary') engraving = true
    if (visual.shape === 'garment') {
      surfaces.add(CLOTH_SURFACES.includes(visual.surface) ? visual.surface : 'cloth')
      surfaces.add('cloth')
      surfaces.add('leather')
    } else if (visual.shape === 'shoes') {
      surfaces.add('cloth')
      surfaces.add('leather')
    } else if (visual.shape === 'hat' || visual.shape === 'face-accessory') {
      surfaces.add('metal')
      surfaces.add('cloth')
      surfaces.add('knit')
    } else if (visual.shape === 'belt-plate') {
      surfaces.add('cloth')
      surfaces.add('leather')
    } else if (visual.shape === 'held-prop' || visual.shape === 'hammer') {
      surfaces.add('leather')
    } else if (visual.shape === 'gauntlet' && visual.motif === 'mitten') {
      surfaces.add('leather')
      surfaces.add(CLOTH_SURFACES.includes(visual.surface) ? visual.surface : 'cloth')
    }
  }
  return { surfaces: [...surfaces], engraving }
}

/** Start loading only what this look needs and wait until those specific textures finish (or fail). */
export async function preloadTextures(
  look: { marking?: ShellMarking; equipment?: Record<string, { visualKey?: string } | undefined> | object; accessory?: string },
  options: { small?: boolean } = {},
): Promise<void> {
  const useSmall = Boolean(options.small)
  const wanted = new Set<string>(['shell-detail'])
  shellDetail(useSmall)
  if (isTextureMarking(look.marking)) {
    wanted.add(`marking-${look.marking}`)
    markingMask(look.marking, () => undefined, useSmall)
  }
  const { surfaces, engraving } = requiredGearTextures({
    equipment: look.equipment as Record<string, { visualKey?: string } | undefined> | undefined,
    accessory: look.accessory,
  })
  for (const surface of surfaces) {
    wanted.add(`gear-${surface}`)
    gearTile(surface, () => undefined, useSmall)
  }
  if (engraving) {
    wanted.add('gear-engraving')
    engravingMask(() => undefined, useSmall)
  }
  const waits: Promise<void>[] = []
  for (const name of wanted) {
    const p = inflight.get(name)
    if (p) waits.push(p)
  }
  await Promise.all(waits)
}
