/**
 * Measure every part of a feeler by arc length along the same centreline.
 * A curl doubles back on itself, so proximity to a joint is ambiguous.
 */
import { LatheGeometry, SphereGeometry, Vector2, Vector3, type CatmullRomCurve3 } from 'three'
import type { AvatarAntennae } from '../avatar/traits'
import { chainWeigh } from './flex'
import { loft, profile, spineFrame } from './loft'
import { alongY, placed, withAo } from './parts'
import type { Rig, Wearable } from './rig'

const v = (x: number, y: number, z: number) => new Vector3(x, y, z)

interface AntennaLayout {
  fitted: boolean
  behindCrown?: boolean
  parent: string
  /** Where the left antenna leaves the head. */
  base: Vector3
  /** The species' own whip, from the base outward. */
  whip: Vector3[]
  /** Overall reach, which the other styles scale to. */
  reach: number
  /** Which way the styles lean front to back. */
  sweep: number
  thick: number
  tip: number
}

/** Antenna styles as paths in (out, up) units of the species' reach, from the base. */
const ANTENNA_PATHS: Record<Exclude<AvatarAntennae, 'whip'>, [number, number][]> = {
  curl: [[0, 0], [0.06, 0.38], [0.2, 0.72], [0.44, 0.84], [0.62, 0.68], [0.6, 0.46], [0.44, 0.42], [0.4, 0.56]],
  plume: [[0, 0], [0.05, 0.3], [0.16, 0.58], [0.34, 0.8], [0.56, 0.9]],
  bolt: [[0, 0], [0.16, 0.26], [0.04, 0.42], [0.3, 0.62], [0.2, 0.78], [0.5, 1]],
  beacon: [[0, 0], [0.05, 0.3], [0.14, 0.56], [0.26, 0.74]],
}

/** Start of each flexible link, in fractions of the full length. */
const LINKS = [0.3, 0.55, 0.78]

/** Two banks of overlapping, flattened barbs sweep away from a raised central shaft. */
function plume(rig: Rig, base: string, curve: CatmullRomCurve3, thick: number) {
  const weigh = chainWeigh(rig, base)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const u = 0.22 + 0.132 * i
      const tip = Math.min(1, u + 0.24)
      const d = curve.getTangentAt(u)
      const width = thick * (1.45 - 0.13 * i)
      const out = v(side * d.y, -side * d.x, -0.34).normalize()
      const spine = spineFrame([
        curve.getPointAt(u).addScaledVector(out, 0.1 * width),
        curve.getPointAt((u + tip) * 0.5).addScaledVector(out, 0.76 * width),
        curve.getPointAt(tip).addScaledVector(out, 1.14 * width),
      ], v(0, 0, 1))
      const flat = { front: 0.58, back: 0.8 }
      const barb = loft({
        keys: profile(spine.length, [[0, 0], [0.27, width * 0.45, flat], [0.55, width * 0.52, flat], [0.86, width * 0.24, flat], [1, 0]]),
        frame: spine.frame,
        rows: 13, radial: 10,
        ao: (_, t) => 0.57 + 0.43 * Math.min(t * 1.7, 1),
      })
      const uv = barb.geometry.getAttribute('uv')
      rig.addSkinned(base, 'fin', barb.geometry, (_, j) => weigh(u + (tip - u) * uv.getY(j)))
    }
  }
}

/** A turned shell collar around a stalk or the base of a beacon lens. */
function collar(rows: [number, number][], size: number, curve: CatmullRomCurve3, u: number) {
  const lathe = new LatheGeometry(rows.map(([r, y]) => new Vector2(r * size, y * size)), 24)
  return placed(withAo(lathe, 0.92), curve.getPointAt(u), alongY(curve.getTangentAt(u)))
}

export function addAntennae(rig: Rig, style: AvatarAntennae, a: AntennaLayout): Wearable['antenna'] {
  const path = style === 'whip' ? a.whip : ANTENNA_PATHS[style].map(([out, up]) => v(a.base.x + out * a.reach, a.base.y + up * a.reach, a.base.z + a.sweep * up * a.reach))
  // Sweep back under the felt cap, leaving the candle stand unobstructed.
  if (a.behindCrown) for (const p of path) p.z = 0.012 - 0.62 * (p.z - a.base.z)
  const t = a.thick
  const tip = style === 'beacon' ? t * 0.61 : style === 'bolt' ? t * 0.5 : style === 'curl' ? Math.max(a.tip, t * 0.31) : a.tip
  const radiusAt = (u: number) => t + (tip - t) * u * (1.26 - 0.26 * u)
  for (const [tag, sign] of [['L', 1], ['R', -1]] as const) {
    const pts = path.map((p) => v(sign * p.x, p.y, p.z))
    const { curve, frame, length } = spineFrame(pts)
    const base = `antenna${tag}`
    rig.addBone(base, a.parent, pts[0])
    const links = rig.addChain(base, curve, LINKS)
    const weigh = chainWeigh(rig, base)

    // Evenly spaced rings through the bends, including the last turn of a curl.
    const keys = [0, 0.026, 0.14, 0.26, 0.38, 0.5, 0.62, 0.74, 0.84, 0.92, 0.979, 1].map((u) => ({
      d: u * length, r: u === 0 || u === 1 ? 0 : radiusAt(u),
    }))
    const shaft = loft({ keys, frame, rows: style === 'curl' || style === 'bolt' ? 80 : 42, radial: 14 })
    const uv = shaft.geometry.getAttribute('uv')
    // Vertices in a row have the same longitudinal coordinate. Evaluate the
    // taper and the joint influences once for the entire ring.
    let row = -1
    let weights: ReturnType<typeof weigh>
    rig.addSkinned(base, 'fin', shaft.geometry, (_, i) => {
      const s = uv.getY(i)
      if (s !== row) {
        row = s
        weights = weigh(shaft.key(row).d / length)
      }
      return weights
    })
    if (!a.fitted) rig.addSkinned(base, 'fin', collar([
      [1.25, -0.26], [1.52, -0.04], [1.56, 0.18], [1.45, 0.37], [1.16, 0.48],
      [1.06, 0.65], [1.06, 0.83], [1.29, 0.94], [1.33, 1.12], [1.23, 1.27], [0.8, 1.32],
    ], t, curve, 0))
    if (style === 'plume') plume(rig, base, curve, t)
    if (style === 'beacon') {
      const end = links[links.length - 1]
      if (!a.fitted) rig.addSkinned(end, 'fin', collar([
        [0.58, -2.82], [0.82, -2.74], [0.91, -2.5], [0.88, -2.37], [1.08, -2.08],
        [1.56, -1.76], [1.66, -1.54], [1.59, -1.38], [1.41, -1.32],
      ], t, curve, 1))
      const bulb = new SphereGeometry(t * 2.06, 28, 18)
      rig.addWorld(end, 'glow', placed(withAo(bulb), curve.getPointAt(1)))
    }
  }
  return { path, thick: t, style, radiusAt }
}
