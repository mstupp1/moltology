/**
 * Baked studio light. The soft lights around the character (sky and floor bounce, the blue fill,
 * the cyan rim and the pink kicker) are painted once into one small environment picture instead
 * of being lit live, so every pixel of the character works out one direct light (the key, which
 * casts the shadow) instead of five. The picture is built on the CPU from a captured studio room
 * plus a soft lobe for each light, then prefiltered once by three's PMREM.
 *
 * Each lobe carries the same total light as the directional light it stands for, so diffuse
 * shading matches; highlights from it are softer, like a large softbox.
 *
 * On top of the lobes sit a few soft studio panels (a key softbox, a rim strip and a low card).
 * They add a gentle sheen to glossy coats, eyes and visors. Their edges are kept very soft and
 * their light low on purpose: sharp, bright panels read as a visible square on the skin and
 * in the eyes.
 */
import { DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, LinearSRGBColorSpace, RGBAFormat, Color, Vector3 } from 'three'
import { ROOM_ENV, ROOM_ENV_RGBE } from './room-env'

export type StageLighting = 'studio' | 'cinematic' | 'scene'

export interface SceneLightHint {
  /** Upper ambient / soft rim tint (`#rrggbb`). */
  sky: string
  /** Lower floor bounce tint (`#rrggbb`). */
  ground: string
  /** Subtle key temperature tint (`#rrggbb`). */
  key: string
  /** Renderer `toneMappingExposure` (~0.82..1.04). */
  exposure: number
}

interface Lobe {
  /** Where the light comes from (towards the light). */
  from: [number, number, number]
  color: number
  /** The directional light's intensity it replaces. */
  intensity: number
  /** Higher is a tighter lobe (12 is about 25 degrees across). */
  sharpness: number
}

/** A flat, hard-edged studio panel, seen from the character. */
interface Panel {
  /** Where the panel's centre is (towards it). */
  from: [number, number, number]
  /** Half its width and height, as the tangent of the angle from its centre. */
  w: number
  h: number
  /** How soft its edges are, in the same units. */
  edge: number
  /** Its radiance, linear RGB. */
  rgb: [number, number, number]
}

/** The studio panels every lighting shares. */
const PANELS: Panel[] = [
  // The key's softbox, up and to the front right: a tall window on every clear coat.
  { from: [3.7, 4.4, 3.8], w: 0.29, h: 0.51, edge: 0.36, rgb: [3.3, 3.09, 2.87] },
  // A thin strip behind on the left that draws a sharp line down the edges.
  { from: [-3.4, 1.2, -2.2], w: 0.09, h: 0.72, edge: 0.22, rgb: [2.5, 4.04, 5.6] },
  // A low warm card at the front for a small catch along the lower curves.
  { from: [-0.8, -0.6, 4.6], w: 0.45, h: 0.06, edge: 0.32, rgb: [0.48, 0.36, 0.33] },
]

/**
 * The live key light is dimmed by this much: the key softbox panel now carries part of its
 * light, so the overall brightness stays about where it was.
 */
export const KEY_WITH_PANELS = 0.94

interface LightRecipe {
  /** How much of the captured room shows (what scene.environmentIntensity was). */
  room: number
  sky: number
  ground: number
  hemi: number
  lobes: Lobe[]
}

/** The same lights stage.ts used to light live, minus the key. */
export const LIGHT_RECIPES: Record<StageLighting, LightRecipe> = {
  studio: {
    room: 0.2,
    sky: 0xe9f2ff,
    ground: 0x76434c,
    hemi: 0.33,
    lobes: [
      { from: [-3.2, 1.6, 2.4], color: 0xafcaff, intensity: 0.38, sharpness: 5 },
      { from: [-2.5, 2.4, -3.6], color: 0x8fdcff, intensity: 3.5, sharpness: 15 },
      { from: [2.5, 3.6, -2.4], color: 0xffc189, intensity: 1.84, sharpness: 13 },
      { from: [0.4, -3.1, 1.2], color: 0xffb18c, intensity: 0.23, sharpness: 4 },
    ],
  },
  cinematic: {
    room: 0.2,
    sky: 0xe7f3ff,
    ground: 0x442b31,
    hemi: 0.27,
    lobes: [
      { from: [-3.2, 1.6, 2.4], color: 0xa3c6ff, intensity: 0.32, sharpness: 6 },
      { from: [-3.1, 2.2, -2.6], color: 0x6bdcff, intensity: 5.3, sharpness: 16 },
      { from: [3.4, 2.6, -2.4], color: 0xffb488, intensity: 2.65, sharpness: 14 },
      { from: [0.4, -2.6, 1.2], color: 0xffc4a4, intensity: 0.22, sharpness: 4 },
    ],
  },
  scene: {
    room: 0.17,
    sky: 0xe6f2f6,
    ground: 0x3b352d,
    hemi: 0.3,
    lobes: [
      // Cool window opposite the key, a narrow backlight and a warm hair light.
      // Keep the sources behind the cast so the face retains a shadow side.
      { from: [-3.2, 1.8, 2.6], color: 0xaacbff, intensity: 0.38, sharpness: 5 },
      { from: [-2.8, 2.0, -3.2], color: 0x80e2ff, intensity: 4.8, sharpness: 18 },
      { from: [2.4, 3.2, -2.8], color: 0xffbc78, intensity: 2.8, sharpness: 13 },
      { from: [0.4, -2.6, 1.2], color: 0xffbea1, intensity: 0.24, sharpness: 4 },
    ],
  },
}

// 512 wide makes PMREM's sharpest level a 128 cube face (256 made it 64), so the panels stay crisp.
const WIDTH = 512
const HEIGHT = 256

let room: Float32Array | null = null

/** The captured room as linear radiance, RGB per texel. */
function roomRadiance(): Float32Array {
  if (room) return room
  const bytes = Uint8Array.from(atob(ROOM_ENV_RGBE), (c) => c.charCodeAt(0))
  room = new Float32Array(ROOM_ENV.width * ROOM_ENV.height * 3)
  for (let i = 0; i < ROOM_ENV.width * ROOM_ENV.height; i++) {
    const e = bytes[i * 4 + 3]
    const s = e ? Math.pow(2, e - 128) / 255 : 0
    room[i * 3] = bytes[i * 4] * s
    room[i * 3 + 1] = bytes[i * 4 + 1] * s
    room[i * 3 + 2] = bytes[i * 4 + 2] * s
  }
  return room
}

/** The room's radiance in a direction, blended between its texels. */
function sampleRoom(u: number, v: number, out: number[]): void {
  const data = roomRadiance()
  const w = ROOM_ENV.width
  const h = ROOM_ENV.height
  const x = (((u * w - 0.5) % w) + w) % w
  const y = Math.min(Math.max(v * h - 0.5, 0), h - 1)
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const x1 = (x0 + 1) % w
  const y1 = Math.min(y0 + 1, h - 1)
  const fx = x - x0
  const fy = y - y0
  for (let c = 0; c < 3; c++) {
    const a = data[(y0 * w + x0) * 3 + c] * (1 - fx) + data[(y0 * w + x1) * 3 + c] * fx
    const b = data[(y1 * w + x0) * 3 + c] * (1 - fx) + data[(y1 * w + x1) * 3 + c] * fx
    out[c] = a * (1 - fy) + b * fy
  }
}

const built = new Map<StageLighting, Uint16Array>()

/**
 * The baked light as an equirectangular half-float picture (512x256, laid out the way three
 * reads equirectangular maps). The pixels are made once per lighting and shared by every stage
 * unless a per-scene `sceneLight` hint customizes `'scene'` ambient/bounce/rim tints.
 */
export function bakedLightTexture(lighting: StageLighting, sceneLight?: SceneLightHint): DataTexture {
  const useCustom = lighting === 'scene' && Boolean(sceneLight)
  let data = useCustom ? undefined : built.get(lighting)
  if (!data) {
    const recipe = LIGHT_RECIPES[lighting]
    const sky = useCustom ? new Color(0xeef4f7).lerp(new Color(sceneLight!.sky), 0.65) : new Color(recipe.sky)
    const ground = useCustom ? new Color(0x3a3530).lerp(new Color(sceneLight!.ground), 0.7) : new Color(recipe.ground)
    const lobes = recipe.lobes.map((l, idx) => {
      const baseColor = new Color(l.color)
      if (useCustom && idx === 1) baseColor.lerp(new Color(sceneLight!.sky), 0.25)
      if (useCustom && idx === 3) baseColor.lerp(new Color(sceneLight!.ground), 0.55)
      return {
        dir: new Vector3(...l.from).normalize(),
        // Peak radiance of a lobe whose total over the sphere is the light's intensity.
        rgb: baseColor.multiplyScalar((l.intensity * l.sharpness) / (2 * Math.PI * (1 - Math.exp(-2 * l.sharpness)))),
        sharpness: l.sharpness,
      }
    })
    const panels = PANELS.map((p) => {
      const c = new Vector3(...p.from).normalize()
      const right = new Vector3(0, 1, 0).cross(c).normalize()
      return { ...p, c, right, up: c.clone().cross(right).normalize() }
    })
    const fill = (x: number) => {
      const t = Math.min(1, Math.max(0, x))
      return t * t * (3 - 2 * t)
    }
    data = new Uint16Array(WIDTH * HEIGHT * 4)
    const px = [0, 0, 0]
    const d = new Vector3()
    for (let y = 0; y < HEIGHT; y++) {
      const v = (y + 0.5) / HEIGHT
      const theta = (v - 0.5) * Math.PI
      for (let x = 0; x < WIDTH; x++) {
        const u = (x + 0.5) / WIDTH
        // three's equirect lookup: u = atan(z, x) / 2pi + 0.5, v = asin(y) / pi + 0.5.
        const phi = (u - 0.5) * 2 * Math.PI
        d.set(Math.cos(theta) * Math.cos(phi), Math.sin(theta), Math.cos(theta) * Math.sin(phi))
        // The room was captured with u = atan(z, x) / 2pi from +x.
        sampleRoom((phi / (2 * Math.PI) + 1) % 1, v, px)
        // A hemisphere light as radiance with the same irradiance: the mid colour everywhere,
        // plus the sky-ground difference growing towards up (a cosine-weighted gather of a
        // linear gradient comes out at 2/3 of it, hence the 0.75).
        const hemi = (sky: number, ground: number) => Math.max(0, (sky + ground) / 2 + 0.75 * (sky - ground) * d.y) * (recipe.hemi / Math.PI)
        let r = px[0] * recipe.room + hemi(sky.r, ground.r)
        let g = px[1] * recipe.room + hemi(sky.g, ground.g)
        let b = px[2] * recipe.room + hemi(sky.b, ground.b)
        for (const l of lobes) {
          const k = Math.exp(l.sharpness * (d.dot(l.dir) - 1))
          r += l.rgb.r * k
          g += l.rgb.g * k
          b += l.rgb.b * k
        }
        for (const p of panels) {
          const along = d.dot(p.c)
          if (along <= 0) continue
          // Where this direction meets the panel's plane, in its own width and height.
          const across = Math.abs(d.dot(p.right) / along)
          const high = Math.abs(d.dot(p.up) / along)
          const k = fill((p.w - across) / p.edge + 0.5) * fill((p.h - high) / p.edge + 0.5)
          if (!k) continue
          r += p.rgb[0] * k
          g += p.rgb[1] * k
          b += p.rgb[2] * k
        }
        const i = (y * WIDTH + x) * 4
        data[i] = DataUtils.toHalfFloat(r)
        data[i + 1] = DataUtils.toHalfFloat(g)
        data[i + 2] = DataUtils.toHalfFloat(b)
        data[i + 3] = DataUtils.toHalfFloat(1)
      }
    }
    if (!useCustom) built.set(lighting, data)
  }
  const texture = new DataTexture(data, WIDTH, HEIGHT, RGBAFormat, HalfFloatType)
  texture.mapping = EquirectangularReflectionMapping
  texture.colorSpace = LinearSRGBColorSpace
  texture.magFilter = texture.minFilter = LinearFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  return texture
}
