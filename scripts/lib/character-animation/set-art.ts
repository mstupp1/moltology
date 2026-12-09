/**
 * Painted art for the animation sets: a background plate and the textures the characters stand on,
 * one kit per set. Prompts live in content/animation/sets/art.json so
 * any agent can make the images (Codex draws them with its own image tool; Claude asks Codex).
 * Raw images land in tmp/anim-art/<set>/raw/, `importArt` fits them to size, and the approved kit
 * is kept in the asset bucket under animation/sets/<set>/ and listed in manifest.json, so every
 * render, on any machine, uses the same art.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createCanvas, loadImage, type Image } from '@napi-rs/canvas'
import type { SceneLightHint } from '../../../src/lib/avatar3d/stage-light'

export const ART_SLOTS = ['plate', 'floor', 'rug'] as const
export type ArtSlot = (typeof ART_SLOTS)[number]
/** All slots go to the 3D set: the plate as a card at the back, the rest as surfaces. */
export const TEXTURE_SLOTS = ART_SLOTS
export type TextureSlot = (typeof TEXTURE_SLOTS)[number]

const ROOT = process.cwd()
const SPEC_PATH = path.join(ROOT, 'content/animation/sets/art.json')
const MANIFEST_PATH = path.join(ROOT, 'content/animation/sets/manifest.json')
export const ART_DIR = path.join(ROOT, 'tmp/anim-art')
const MEDIA_ORIGIN = process.env.ANIM_ART_ORIGIN ?? 'https://moltology.org/media'

interface SlotSpec {
  size: string
  aspect: string
  note: string
  tile?: boolean
  transparent?: boolean
}
export interface ArtSpec {
  style: string
  slots: Record<ArtSlot, SlotSpec>
  sets: Record<string, Partial<Record<ArtSlot, string>>>
  variants?: Record<string, string>
  setVariants?: Record<string, Partial<Record<ArtSlot, string>>>
}
export type ArtManifest = Record<string, Partial<Record<ArtSlot, { key: string; sha: string }>>>

/** Manifest and local-folder key for a set (or `<set>@<variant>` when a seasonal variant is used). */
export function artKey(set: string, variant?: string): string {
  const v = variant?.trim()
  return v ? `${set}@${v}` : set
}

export function loadArtSpec(): ArtSpec {
  return JSON.parse(fs.readFileSync(SPEC_PATH, 'utf8'))
}

export function loadManifest(): ArtManifest {
  return fs.existsSync(MANIFEST_PATH) ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) : {}
}

export function saveManifest(manifest: ArtManifest) {
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`)
}

/** The slots a set has prompts for, in a fixed order. */
export function slotsOf(spec: ArtSpec, set: string): ArtSlot[] {
  const prompts = spec.sets[set]
  if (!prompts) throw new Error(`No art prompts for set "${set}" in content/animation/sets/art.json`)
  return ART_SLOTS.filter((s) => prompts[s])
}

/** The full prompt for one image: what to draw, how this kind of image is framed, the house style. */
export function artPrompt(spec: ArtSpec, set: string, slot: ArtSlot, variant?: string): string {
  const base = spec.sets[set]?.[slot]
  if (!base) throw new Error(`No ${slot} prompt for set "${set}"`)
  let what = base
  const v = variant?.trim()
  if (v) {
    const custom = spec.setVariants?.[artKey(set, v)]?.[slot]
    if (custom) {
      what = custom
    } else {
      const mod = spec.variants?.[v]
      if (!mod) throw new Error(`Unknown variant "${v}" in content/animation/sets/art.json`)
      what = `${base} ${mod}`
    }
  }
  const s = spec.slots[slot]
  const alpha = s.transparent
    ? ' Output a PNG with a transparent background. If a transparent background is not possible, put everything on a perfectly flat, solid #FF00FF magenta background with no gradient or shadow, and use no magenta anywhere in the scenery.'
    : ''
  return `${what} ${s.note} ${spec.style} Format: ${s.aspect}, ${s.size}.${alpha}`
}

export const rawPath = (set: string, slot: ArtSlot, variant?: string) => path.join(ART_DIR, artKey(set, variant), 'raw', `${slot}.png`)
const extOf = (_slot: ArtSlot) => 'jpg'
export const finalPath = (set: string, slot: ArtSlot, variant?: string) => path.join(ART_DIR, artKey(set, variant), `${slot}.${extOf(slot)}`)
export const bucketKey = (set: string, slot: ArtSlot, variant?: string) => {
  const v = variant?.trim()
  return v ? `animation/sets/${set}/variants/${v}/${slot}.${extOf(slot)}` : `animation/sets/${set}/${slot}.${extOf(slot)}`
}

/** Draws an image to cover a w×h canvas, cropping the overflow from the centre. */
function cover(image: Image, w: number, h: number) {
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d')
  const scale = Math.max(w / image.width, h / image.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, (w - image.width * scale) / 2, (h - image.height * scale) / 2, image.width * scale, image.height * scale)
  return { canvas, ctx }
}

/**
 * Makes a texture repeat without a visible seam: blends the image with a copy shifted by half its
 * size (whose edges line up by construction), using the shifted copy near the edges.
 */
export function makeSeamless(data: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // 0 at an edge, 1 in the middle; the shifted copy is used where this is small.
      const ex = Math.min(x, w - 1 - x) / (w / 2)
      const ey = Math.min(y, h - 1 - y) / (h / 2)
      const keep = Math.min(1, Math.min(ex, ey) * 2.2)
      const sx = (x + w / 2) % w
      const sy = (y + h / 2) % h
      const i = (y * w + x) * 4
      const j = (sy * w + sx) * 4
      for (let c = 0; c < 4; c++) out[i + c] = data[i + c] * keep + data[j + c] * (1 - keep)
    }
  }
  return out
}

/** Share of pixels close to a colour. */
function shareNear(data: Uint8ClampedArray, [r, g, b]: number[], within: number): number {
  let n = 0
  for (let p = 0; p < data.length; p += 16) if (Math.hypot(data[p] - r, data[p + 1] - g, data[p + 2] - b) < within) n++
  return n / (data.length / 16)
}

/**
 * Turns a flat key colour transparent, with a soft edge: magenta when the image uses it (the
 * prompt's fallback), else a colour shared by all four corners. Images that already have
 * transparency are left alone. Returns whether anything was keyed.
 */
export function keyOut(data: Uint8ClampedArray, w: number, h: number): boolean {
  const corners = [0, w - 1, (h - 1) * w, h * w - 1].map((p) => [data[p * 4], data[p * 4 + 1], data[p * 4 + 2], data[p * 4 + 3]])
  if (corners.some((c) => c[3] < 250)) return false
  let key: number[] | null = shareNear(data, [255, 0, 255], 90) > 0.03 ? [255, 0, 255] : null
  if (!key) {
    const mean = [0, 1, 2].map((k) => corners.reduce((sum, c) => sum + c[k], 0) / 4)
    if (corners.some((c) => Math.hypot(c[0] - mean[0], c[1] - mean[1], c[2] - mean[2]) > 40)) return false
    key = mean
  }
  for (let p = 0; p < w * h; p++) {
    const d = Math.hypot(data[p * 4] - key[0], data[p * 4 + 1] - key[1], data[p * 4 + 2] - key[2])
    const a = Math.max(0, Math.min(1, (d - 70) / 60))
    data[p * 4 + 3] = Math.round(data[p * 4 + 3] * a)
    // Pull leftover magenta fringe toward neutral on the soft edge.
    if (a < 1 && key[1] === 0) data[p * 4 + 1] = Math.max(data[p * 4 + 1], Math.min(data[p * 4], data[p * 4 + 2]) * 0.6)
  }
  return true
}

/** Fits a raw image to its slot: size, seamless repeat, transparency. Returns the output path. */
export async function importArt(spec: ArtSpec, set: string, slot: ArtSlot, from = rawPath(set, slot), variant?: string): Promise<string> {
  const s = spec.slots[slot]
  const [w, h] = s.size.split('x').map(Number)
  const image = await loadImage(fs.readFileSync(from))
  const { canvas, ctx } = cover(image, w, h)
  if (s.tile || s.transparent) {
    const pixels = ctx.getImageData(0, 0, w, h)
    if (s.transparent) keyOut(pixels.data, w, h)
    if (s.tile) pixels.data.set(makeSeamless(pixels.data, w, h))
    ctx.putImageData(pixels, 0, 0)
  }
  const out = finalPath(set, slot, variant)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, extOf(slot) === 'png' ? canvas.toBuffer('image/png') : canvas.toBuffer('image/jpeg', 90))
  return out
}

export const sha = (file: string) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 12)

/**
 * The art for a set, as local files. A freshly imported file in tmp/anim-art/<key>/ wins (so a new
 * kit can be tried before it is uploaded); otherwise the manifest's version is fetched from the
 * bucket once and cached. When `variant` is set, matching variant slots override the base set and
 * missing variant slots fall back gracefully to the base set. Sets without art return an empty record.
 */
export async function setArtFiles(
  set: string | undefined,
  variant?: string,
  opts?: { manifest?: ArtManifest; artDir?: string },
): Promise<Partial<Record<ArtSlot, string>>> {
  if (!set) return {}
  const manifestData = opts?.manifest ?? loadManifest()
  const artDir = opts?.artDir ?? ART_DIR
  const resolveGroup = async (key: string): Promise<Partial<Record<ArtSlot, string>>> => {
    const manifest = manifestData[key] ?? {}
    const out: Partial<Record<ArtSlot, string>> = {}
    for (const slot of ART_SLOTS) {
      const local = path.join(artDir, key, `${slot}.${extOf(slot)}`)
      if (fs.existsSync(local)) {
        out[slot] = local
        continue
      }
      const entry = manifest[slot]
      if (!entry) continue
      const cached = path.join(artDir, 'cache', key, `${slot}-${entry.sha}${path.extname(entry.key)}`)
      if (!fs.existsSync(cached)) {
        const response = await fetch(`${MEDIA_ORIGIN}/${entry.key}?v=${entry.sha}`)
        if (!response.ok) throw new Error(`Could not fetch set art ${entry.key}: ${response.status}`)
        fs.mkdirSync(path.dirname(cached), { recursive: true })
        fs.writeFileSync(cached, Buffer.from(await response.arrayBuffer()))
      }
      out[slot] = cached
    }
    return out
  }
  const base = await resolveGroup(set)
  const v = variant?.trim()
  if (!v) return base
  const overlay = await resolveGroup(artKey(set, v))
  return { ...base, ...overlay }
}

/** Encodes a local image file (png, webp, jpg/jpeg) as a data URL for the browser renderer. */
export function fileDataUrl(file: string): string {
  const ext = path.extname(file).toLowerCase()
  const mime = ext === '.png' ? 'png' : ext === '.webp' ? 'webp' : 'jpeg'
  return `data:image/${mime};base64,${fs.readFileSync(file).toString('base64')}`
}

/** Texture files as data URLs for the browser renderer. */
export function textureUrls(files: Partial<Record<ArtSlot, string>>): Partial<Record<TextureSlot, string>> {
  const out: Partial<Record<TextureSlot, string>> = {}
  for (const slot of TEXTURE_SLOTS) {
    const file = files[slot]
    if (file) out[slot] = fileDataUrl(file)
  }
  return out
}

const toHex = (rgb: readonly [number, number, number]) =>
  `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`

/** Samples upper ambient, lower floor bounce, key temperature, and exposure from a backdrop image. */
export async function sampleBackdropLight(imagePath: string): Promise<SceneLightHint> {
  const image = await loadImage(fs.readFileSync(imagePath))
  const size = 32
  const canvas = createCanvas(size, size)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0, size, size)
  const data = ctx.getImageData(0, 0, size, size).data
  const avgRows = (yStart: number, yEnd: number): [number, number, number] => {
    let r = 0
    let g = 0
    let b = 0
    let count = 0
    for (let y = yStart; y <= yEnd; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4
        r += data[i]
        g += data[i + 1]
        b += data[i + 2]
        count++
      }
    }
    return [r / count, g / count, b / count]
  }
  const skyRaw = avgRows(0, 12)
  const groundRgb = avgRows(21, 31)
  const allRgb = avgRows(0, 31)
  const skyLuma = 0.2126 * skyRaw[0] + 0.7152 * skyRaw[1] + 0.0722 * skyRaw[2]
  const skyLift = skyLuma < 45 ? (45 - skyLuma) * 0.65 : 0
  const skyRgb: [number, number, number] = [skyRaw[0] + skyLift, skyRaw[1] + skyLift, skyRaw[2] + skyLift]
  const keyRgb: [number, number, number] = [
    255 * 0.75 + allRgb[0] * 0.25,
    248 * 0.75 + allRgb[1] * 0.25,
    239 * 0.75 + allRgb[2] * 0.25,
  ]
  const luma = (0.2126 * allRgb[0] + 0.7152 * allRgb[1] + 0.0722 * allRgb[2]) / 255
  const exposure = Math.round(Math.min(1.04, Math.max(0.82, 0.82 + luma * 0.28)) * 100) / 100
  return {
    sky: toHex(skyRgb),
    ground: toHex(groundRgb),
    key: toHex(keyRgb),
    exposure,
  }
}
