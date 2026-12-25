/** Patterns and sleeves share the same curved fabric coordinates as the
 * garment. A printed stripe is a thin patch of colour, not a rope. */
import { CircleGeometry, SphereGeometry, TorusGeometry, type BufferGeometry, type Vector3 } from 'three'
import type { Print } from '../gear/types'
import { plush, turned } from './gear-detail'
import { Kit, SIDES, smooth, v, type Tone } from './gear-kit'
import { loftDetail } from './loft'
import { surfacePatch } from './parts'
import type { Wearable } from './rig'

const TAU = Math.PI * 2
const FRONT = v(0, 0, 1)
type Surface = (phi: number, t: number, lift?: number) => Vector3
type Add = (tone: Tone, g: BufferGeometry) => void

/** From cuff to shoulder or hem to collar. Use the physical width and
 * height for a consistent size of print across arms and short torsos. */
export function printFabric(print: Print, at: Surface, add: Add, radius: number, height: number, sleeve = false, keep: (phi: number, t: number) => boolean = () => true) {
  const cols = Math.max(22, Math.round((sleeve ? 32 : 72) * loftDetail()))
  const band = (t: number, width: number, tone: Tone) => {
    const row = (u: number, d: number) => at((2 * u - 1) * Math.PI, t + (d - 0.5) * width / height, 0.0045)
    add(tone, surfacePatch(row, FRONT, cols, 2))
  }
  if (print === 'stripes' || print === 'plaid') {
    const plaid = print === 'plaid'
    const count = Math.max(1, Math.round(height / (plaid ? 0.089 : 0.074)))
    for (let i = 0; i < count; i++) {
      const centre = (i + 0.5) / count
      band(centre, Math.min(height / count * 0.31, plaid ? 0.019 : 0.017), 'seam')
      if (plaid) band(centre + 0.246 / count, 0.004, 'soft')
    }
    if (plaid) {
      const around = Math.max(5, Math.round(TAU * radius / 0.114))
      for (let i = 0; i < around; i++) {
        const phi = (i + 0.5) * TAU / around
        const stripe = (offset: number, width: number, tone: Tone) => {
          const row = (u: number, t: number) => at(phi + (offset + (u - 0.5) * width) / radius, t, 0.006)
          add(tone, surfacePatch(row, v(Math.sin(phi), 0, Math.cos(phi)), 1, sleeve ? 10 : 20))
        }
        stripe(0, 0.021, 'seam')
        stripe(0.024, 0.004, 'soft')
      }
    }
    return
  }

  const floral = print === 'flowers'
  const rows = Math.max(1, Math.round(height / (floral ? 0.113 : 0.079)))
  const count = Math.round(TAU * radius / (floral ? 0.132 : 0.091))
  // Flat polar marks conform to the shell, including the sleeve's tighter
  // curve. A scalloped outline gives a flower its five cupped petals.
  for (let i = 0; i < rows; i++) {
    const t = (i + 0.5) / rows
    for (let j = 0; j < count; j++) {
      const phi = TAU * (j + (i % 2 ? 0.77 : 0.27)) / count
      if (!keep(phi, t)) continue
      const mark = (r: number, petals: boolean, lift: number) => {
        const disc = new CircleGeometry(1, petals ? 30 : 10)
        const p = disc.attributes.position
        for (let k = 0; k < p.count; k++) {
          const x = p.getX(k)
          const y = p.getY(k)
          const size = r * (petals ? 0.76 + 0.24 * Math.cos(5 * Math.atan2(y, x) + i * 0.92 + j * 1.72) : 1)
          const q = at(phi + size * x / radius, t + size * y / height, lift)
          p.setXYZ(k, q.x, q.y, q.z)
        }
        disc.computeVertexNormals()
        return disc
      }
      if (floral) {
        const r = Math.min(0.041, 0.404 * height / rows)
        add('soft', mark(r, true, 0.005))
        add('seam', mark(0.25 * r, false, 0.007))
      } else add('seam', mark(Math.min(0.012, 0.18 * height / rows), false, 0.0045))
    }
  }
}

/** The arm and forearm bend separately. Round the sleeve head over the
 * joint and turn the inside of the cuff back under the outer layer. */
export function sleeves(kit: Kit, wear: Wearable) {
  const { motif, print, surface } = kit.visual
  const { upper, fore, radius } = wear.arm
  const short = motif === 'shirt'
  const puff = motif === 'puffer'
  const bell = motif === 'robe'
  const knit = motif === 'sweater' || motif === 'hoodie'
  const fur = motif === 'santa'
  const formal = motif === 'blazer' || motif === 'coat' || motif === 'jacket'
  const size = radius * 1.14 + (puff ? 0.037 : knit || bell ? 0.029 : 0.023)
  const cols = Math.round(32 * loftDetail())
  for (const { tag } of SIDES) {
    for (const lower of short ? [false] : [false, true]) {
      const bone = (lower ? 'forearm' : 'arm') + tag
      const length = lower ? fore * (print === 'plaid' ? 0.706 : 0.855) : upper * (short ? 0.628 : 1)
      const end = lower || short
      const r = (t: number) => {
        const shoulder = lower ? 0 : (1 - smooth(0, short ? 0.94 : 0.61, 1 - t)) * radius * 0.47
        const flare = lower && bell ? 0.465 * radius * smooth(0.49, 0, t) : 0
        const quilt = puff ? 0.023 * Math.abs(Math.sin(3 * Math.PI * t)) ** 0.65 : 0
        return size + shoulder + flare + quilt + 0.005 * Math.sin(Math.PI * t)
      }
      const at: Surface = (phi, t, lift = 0) => {
        const width = r(t) + lift
        return v(width * Math.sin(phi), (t - 1) * length, width * Math.cos(phi))
      }
      const add: Add = (tone, g) => kit.add(bone, tone, g)
      const profile: [number, number][] = [[end ? radius * 0.83 : 0, -length + 0.005]]
      const rows = puff ? 18 : 10
      for (let i = 0; i <= rows; i++) profile.push([r(i / rows), length * (i / rows - 1)])
      for (let i = 1; i <= 6; i++) {
        const a = i * Math.PI / 12
        profile.push([r(1) * Math.cos(a), r(1) * Math.sin(a) * (lower ? 0.71 : 0.978)])
      }
      add('fabric', turned(profile, cols))
      if (print) printFabric(print, (a, t, lift) => at(a, 0.14 + 0.83 * t, lift), add, r(0.5), length * 0.83, true)
      if (!end) continue
      const tone = motif === 'pilgrim' || fur ? 'soft' : motif === 'divesuit' ? 'dark' : 'fabric'
      const h = Math.min(length * 0.4, motif === 'pilgrim' ? 0.076 : short ? 0.031 : fur ? 0.065 : 0.047)
      const R = r(0) + (fur ? 0.03 : 0.012)
      const seamR = Math.max(R - 0.003, r(h / length) + 0.007)
      const cuff = turned([
        [radius, -0.01], [R - 0.012, -0.011], [R, -0.002], [R, 0.24 * h],
        [seamR, 0.86 * h], [seamR - 0.006, h], [r(h / length) - 0.009, h],
      ], knit ? 48 : cols)
      if (knit) {
        const p = cuff.attributes.position
        for (let i = 0; i < p.count; i++) {
          const rib = 1 + 0.028 * Math.cos(16 * Math.atan2(p.getX(i), p.getZ(i)))
          p.setXYZ(i, p.getX(i) * rib, p.getY(i), p.getZ(i) * rib)
        }
        cuff.computeVertexNormals()
      }
      if (fur) {
        const roll = Array.from({ length: 16 }, (_, i) => v((R - 0.022) * Math.sin(i * TAU / 16), h * 0.45 - length, (R - 0.022) * Math.cos(i * TAU / 16)))
        add(tone, plush(roll, h * 0.52, true))
        continue
      }
      add(tone, cuff.translate(0, -length, 0))
      const rim = (y: number, width: number, colour: Tone) =>
        add(colour, new TorusGeometry(R + (seamR - R) * y, width, 6, cols).rotateX(Math.PI / 2).translate(0, h * y - length, 0))
      if (bell || short || formal || motif === 'elf') rim(0.15, bell ? 0.008 : 0.004, bell || formal ? 'trim' : 'seam')
      if (bell || surface === 'denim') rim(0.78, 0.003, 'seam')
      if (formal || motif === 'pilgrim') {
        const buttons = formal && surface !== 'denim' ? 2 : 1
        for (let i = 0; i < buttons; i++) {
          add('trim', new SphereGeometry(0.009, 10, 6).scale(1, 1, 0.55).translate(0, -length + (i + 0.5) * h / buttons, R))
        }
      }
    }
  }
}
