/**
 * Cut tailored clothes on one smooth form over the chest and waist. The
 * outside, lining and lapels use the same coordinates and skinning, including
 * on crabs where the shell and belly move on two different bones.
 */
import type { BufferGeometry, Vector3 } from 'three'
import { Kit, SIDES, piping, smooth, stud, tube, v, type Tone } from './gear-kit'
import { keySampler } from './loft'
import { surfacePatch } from './parts'
import type { Wearable } from './rig'

const TAU = Math.PI * 2
const FRONT = v(0, 0, 1)
const BACK = v(0, 0, -1)
const UP = v(0, 1, 0)
const DOWN = v(0, -1, 0)

/** Smooth envelope of two overlapping sections without a crease where they meet. */
const envelope = (a: number, b: number) => Math.max(a, b) + 0.018 * Math.max(0, 1 - Math.abs(a - b) / 0.072) ** 2

function dressForm(wear: Wearable, neck: (phi: number) => number, hem: number) {
  const { loft: body } = wear.torso
  const { loft: head } = wear.head
  const crab = wear.race === 'crab'
  // Use the underlying profiles, without copying the individual shell
  // ridges. Let cloth hang off the wider section just above this row.
  const section = (y: number) => {
    const b = body.key(body.sAt(y + 0.015))
    const h = head.key(head.sAt(y + (crab ? 0.032 : 0.018)))
    const front = envelope(b.z + b.r * b.front + 0.051, h.z + h.r * h.front + 0.034)
    const back = -envelope(-b.z + b.r * b.back + 0.033, -h.z + h.r * h.back + 0.032)
    const half = envelope(b.r + 0.041, h.r + 0.032)
    return { half, mid: (front + back) / 2, depth: (front - back) / 2, n: h.n }
  }
  // The fabric bridges the inward curve below the shoulders, and eases
  // in over the hips. Even a short crab's jacket has a distinct waist.
  const hi = crab ? 0.91 : 1.085
  const shoulder = section(hi)
  const low = section(hem)
  const height = neck(0) - hem
  const span = neck(Math.PI) - hem
  // Fit a handful of smooth rings once. Every cut, including the edge
  // of a lapel, samples the same spline between them.
  const rowAt = keySampler(Array.from({ length: 17 }, (_, i) => {
    const y = hem + span * i / 16
    const row = section(y)
    const f = Math.min(1, (y - hem) / (hi - hem))
    const drape = (a: number, b: number) => a + (b - a) * (1 - (1 - f) ** 1.6)
    const r = envelope(row.half, drape(Math.max(low.half, crab ? 0.314 : 0.216), shoulder.half))
    const mid = row.mid * f + drape(low.mid, shoulder.mid) * (1 - f)
    const depth = envelope(row.depth, drape(low.depth, shoulder.depth))
    return { d: y, r, mid, depth, n: row.n }
  }))
  const at = (phi: number, t: number, lift = 0) => {
    const angle = Math.abs(phi > Math.PI ? phi - TAU : phi)
    // End below the back spines on a crab, rise at the shoulders on a lobster.
    const top = crab
      ? Math.min(neck(angle), neck(0) + 0.105)
      : neck(angle) - 0.044 * (1 - smooth(0.35, 1.5, angle))
    const y = hem + t * (top - hem)
    const row = rowAt((y - hem) / span)
    const fold = 0.004 * Math.sin(7 * phi + t * 1.8) * Math.sin(Math.PI * t)
    const power = 2 / (2 + (row.n - 2) * smooth(hi - 0.07, hi, y))
    const round = (x: number) => Math.sign(x) * Math.abs(x) ** power
    return v((row.r + lift + fold) * round(Math.sin(phi)), y, row.mid + (row.depth + lift + fold) * round(Math.cos(phi)))
  }
  const weigh = (p: Vector3): [string, number][] => {
    const chest = smooth(hem + height * 0.13, hem + height * 0.78, p.y)
    return [[wear.head.bone, chest], [wear.torso.bone, 1 - chest]]
  }
  const normal = (phi: number, t: number) => at(phi + 0.005, t).sub(at(phi - 0.005, t))
    .cross(at(phi, t + 0.005).sub(at(phi, t - 0.005))).normalize()
  return { at, normal, weigh }
}

const path = (n: number, point: (t: number) => Vector3) => Array.from({ length: n + 1 }, (_, i) => point(i / n))

export function tailoredJacket(kit: Kit, wear: Wearable, neck: (phi: number) => number, hem: number) {
  const { motif, construction } = kit.visual
  const coat = motif === 'coat'
  const blazer = motif === 'blazer'
  const suit = motif === 'jacket' && construction >= 3
  const { at, normal, weigh } = dressForm(wear, neck, hem)
  const add = (tone: Tone, geo: BufferGeometry) => kit.addBending(tone, geo, weigh)
  const fold = 0.4
  const edge = (t: number) => 0.56 * Math.max(0, (t - fold) / (1 - fold)) ** 0.84

  // One cut from the right front around the back to the left front.
  add('fabric', surfacePatch((u, t) => at(edge(t) + u * (TAU - 2 * edge(t)), t), BACK, 64, 30))
  const lining = coat ? 'dark' : 'soft'
  add(lining, surfacePatch((u, t) => at((u * 2 - 1) * 0.63, 0.35 + t * 0.65, -0.011), FRONT, 22, 17))
  // The top and bottom edges turn back inside the garment.
  add('fabric', surfacePatch((u, t) => at(u * TAU, 0, -0.115 * t), DOWN, 64, 2))
  add(lining, surfacePatch((u, t) => at(u * TAU, 1, -0.106 * t), UP, 64, 2))
  const ring = (t: number) => path(48, (u) => at(u * TAU, t)).slice(1)
  add('fabric', piping(ring(0.02), 0.009))
  add('fabric', tube(path(54, u => at(0.56 + u * (TAU - 1.12), 1)), 0.015, 100))

  // Folded lapels widen up the V and turn in at the collar. The piping
  // tracks the actual cut, so it follows the fabric through a turn.
  for (const { s } of SIDES) {
    const lapel = (u: number, v: number) => {
      const t = fold + (1 - fold) * v
      const w = (0.052 + 0.32 * v) * (1 - 0.47 * Math.max(0, 1 - Math.abs(v - 0.8) * 10))
      const lift = 0.004 + 0.013 * Math.sin(Math.PI * u) + 0.008 * (1 - u)
      return at(s * (edge(t) + (w + 0.024) * u - 0.02), t, lift)
    }
    add(blazer ? 'seam' : 'fabric', surfacePatch(lapel, FRONT, 7, 25))
    add(blazer ? 'trim' : 'seam', tube(path(24, (t) => lapel(0, t)), 0.004, 36))
    add('fabric', tube(path(24, (t) => lapel(1, t)), 0.005, 36))
    add('fabric', tube(path(16, (t) => at(s * (1.12 + t * 0.2), t, 0.001)), 0.004, 24))
  }
  add('fabric', tube(path(12, t => at(0, fold * t, 0.003)), 0.009, 22))
  for (const phi of construction >= 4 ? [-0.17, 0.17] : [0.064]) {
    for (const t of [0.31, 0.125]) {
      add(coat ? 'dark' : 'trim', stud(at(phi, t, 0.007), normal(phi, t), 0.015, 0.015, 0.009))
    }
  }
  if (suit) {
    add('dark', surfacePatch((u, t) => at((2 * u - 1) * (0.099 - t * 0.052), 0.44 + 0.56 * t, -0.002), FRONT, 8, 16))
    add('dark', stud(at(0, 0.92, 0.003), normal(0, 0.92), 0.028, 0.026))
    add('soft', surfacePatch((u, t) => at(-0.99 + u * 0.3, 0.5 + t * (0.09 + 0.05 * Math.sin(u * 3 * Math.PI)), 0.006), FRONT, 14, 4))
    add('fabric', tube(path(10, u => at(-1.02 + u * 0.37, 0.5, 0.011)), 0.01, 18))
  }
  if (coat && construction === 3) add('dark', piping(ring(0.951), 0.024))
  if (coat && construction >= 4) {
    add('trim', piping(ring(0.26), 0.019))
    add('dark', stud(at(0, 0.26, 0.025), normal(0, 0.26), 0.038, 0.03))
  }
  return (phi: number) => at(phi, 0, -0.004)
}
