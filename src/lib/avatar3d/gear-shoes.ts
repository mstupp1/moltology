import { LatheGeometry, Vector2 } from 'three'
import { Kit, SIDES, stud, tube, v, type Tone } from './gear-kit'
import { loft, uprightFrame } from './loft'
import type { Wearable } from './rig'

/** Shoes roll with the foot, while the shaft bends with the shin. The sole starts
 * at the same ground plane as the bare toes, even on the heavy diving boots. */
export function shoes(kit: Kit, wear: Wearable): void {
  const { ankle, footWidth, footLength, shin, radius } = wear.leg
  const { motif, construction: n } = kit.visual
  const boot = motif === 'boot'
  const heavy = boot && n >= 3
  const sneaker = motif === 'hi-top'
  const sandal = motif === 'sandal'
  const sole = ankle * (heavy ? 0.48 : sandal ? 0.22 : 0.34)
  const width = footWidth * (sandal ? 0.71 : 0.56)
  // Each ring gives the height above the floor, half width, toe and heel reach.
  // The rounded heel is narrower than the toe box.
  const last = (rings: [number, number, number, number][]) => loft({
    frame: uprightFrame,
    keys: rings.map(([y, w, toe, heel]) => ({
      d: y - ankle, r: width * w, z: (toe - heel) * footLength / 2,
      depth: (toe + heel) * footLength / (2 * width), n: sandal ? 3 : 2.55,
    })),
    shape: (k, theta) => {
      const z = Math.sin(theta)
      const x = Math.cos(theta)
      const round = (a: number) => Math.sign(a) * Math.pow(Math.abs(a), 2 / k.n)
      return [k.r * round(x) * (0.92 + 0.15 * z), k.r * k.depth * round(z)]
    },
    rows: rings.length * 2 + 1, radial: 32,
  })
  for (const { tag, s } of SIDES) {
    const foot = 'foot' + tag
    const leg = 'shin' + tag
    const soleTone = sneaker || sandal ? 'seam' : 'dark'
    kit.add(foot, soleTone, last([
      [0, 0, 0.93, 0.51], [0, 0.91, 0.93, 0.51], [sole * 0.22, 1, 0.93, 0.51],
      [sole * 0.82, 1, 0.93, 0.51], [sole, 0.97, 0.93, 0.51], [sole, 0, 0.93, 0.51],
    ]).geometry)
    if (sandal) {
      // One continuous strap over all three toes, with a second at the instep.
      for (const [z, height, span] of [[0.46, 0.98, 0.61], [0.15, 1.18, 0.55]]) {
        const path = Array.from({ length: 13 }, (_, i) => {
          const a = i / 12 * Math.PI
          return v(footWidth * span * Math.cos(a), sole - ankle + (height * ankle - sole) * Math.pow(Math.sin(a), 0.56), footLength * z)
        })
        kit.add(foot, 'fabric', tube(path, 0.019, 24))
      }
      kit.add(foot, 'fabric', tube([-1, -0.7, 0, 0.7, 1].map((t) => v(t * footWidth * 0.49, -ankle * 0.39, footLength * (0.15 - 0.6 * Math.sqrt(1 - t * t)))), 0.016, 24))
      kit.add(foot, 'trim', stud(v(s * footWidth * 0.49, -ankle * 0.39, footLength * 0.15), v(s, 0, 0), 0.027))
      continue
    }

    kit.hideShell(foot)
    const upper = last([
      [sole * 0.7, 0.89, 0.93, 0.51], [sole, 0.955, 0.93, 0.51],
      [ankle * 0.66, 0.95, 0.93, 0.51], [ankle * 0.91, 0.88, 0.93, 0.53],
      [ankle * 1.09, 0.76, 0.85, 0.56], [ankle * 1.32, 0.67, 0.62, 0.61],
      [ankle * 1.47, 0.55, 0.58, 0.58], [ankle * 1.47, 0, 0.58, 0.58],
    ])
    kit.add(foot, boot ? 'plate' : 'paint', upper.geometry)
    // Trace the upper itself so the welt, vents and lower laces follow its slope.
    const at = (h: number, a: number, lift = 0.005) => {
      const t = upper.sAt((h - 1) * ankle)
      return upper.point(t, a).addScaledVector(upper.normal(t, a), lift)
    }
    const ring = (h: number, start: number, length: number) => Array.from({ length: 25 }, (_, i) => at(h, start + length * i / 24, 0))
    kit.add(foot, sneaker ? 'soft' : 'seam', tube(ring(sole / ankle + 0.06, 0, Math.PI * 2), 0.008, 48))
    if (motif === 'clog') {
      kit.add(foot, 'seam', tube(ring(0.91, -Math.PI, Math.PI), 0.018, 32))
      for (const a of [0, Math.PI]) kit.add(foot, 'soft', stud(at(0.91, a), v(Math.cos(a), 0, 0), 0.024))
      for (const a of [-0.64, -0.32, 0, 0.32, 0.64]) {
        kit.add(foot, 'dark', stud(at(1.08, Math.PI / 2 + a, 0), v(-Math.sin(a), 1, Math.cos(a)), 0.014, 0.019, 0.006))
      }
      continue
    }

    // A padded shaft with an inward return at the top. Leave room for the
    // canvas and rubber ankle seal of the dive suit inside the boot.
    const r = radius + (boot ? 0.05 : 0.034)
    const top = boot ? 0.46 : 0.66
    const band = (tone: Tone, profile: [number, number][]) => {
      kit.add(leg, tone, new LatheGeometry(profile.map(([t, dr]) => new Vector2(r + dr, -shin * t)), 24))
    }
    band(boot ? 'plate' : 'paint', [[1.08, -0.03], [1, 0.007], [0.89, 0.004], [0.8, 0], [top, 0], [top, -0.06]])
    if (boot) {
      if (n >= 1) band('soft', [[top + 0.16, -0.005], [top + 0.15, 0.017], [top + 0.12, 0.025], [top, 0.025], [top - 0.022, 0.014], [top - 0.025, -0.052], [top + 0.03, -0.063]])
      if (n >= 2) {
        for (const t of [0.68, 0.82]) {
          band('dark', [[t + 0.04, -0.004], [t + 0.03, 0.012], [t - 0.03, 0.012], [t - 0.04, -0.004]])
          const axis = v(s * 0.8, 0, 0.6)
          kit.add(leg, 'soft', stud(axis.clone().multiplyScalar(r + 0.014).setY(-t * shin), axis, 0.026, 0.019, 0.009))
        }
      }
      if (heavy) kit.add(foot, 'trim', last([
        [sole * 0.9, 0.8, 0.93, 0.08], [sole, 0.91, 0.98, 0.08], [ankle * 0.84, 0.87, 0.98, 0.08],
        [ankle * 1.08, 0.72, 0.98, 0.08], [ankle * 1.18, 0, 0.98, 0.08],
      ]).geometry)
    } else {
      band('seam', [[top + 0.08, -0.005], [top + 0.07, 0.01], [top, 0.01], [top - 0.02, -0.003], [top, -0.045]])
      for (const sign of [-1, 1]) {
        const lace = (u: number, t: number) => v(r * Math.sin(u), -t * shin, r * Math.cos(u))
        for (const t of [0.76, 0.865]) {
          kit.add(leg, 'soft', tube([lace(sign * 0.56, t), lace(0, t + 0.05).add(v(0, 0, 0.014)), lace(-sign * 0.56, t + 0.1)], 0.01, 10))
        }
        kit.add(foot, 'soft', tube([at(1.12, Math.PI / 2 + sign * 0.46), at(1.2, Math.PI / 2, 0.014), at(1.3, Math.PI / 2 - sign * 0.46)], 0.01, 12))
      }
      if (n >= 2) {
        const axis = v(s * 0.8, 0, -0.6)
        const centre = axis.clone().multiplyScalar(r).setY(-shin * 0.84)
        kit.add(leg, 'seam', stud(centre, axis, 0.039, 0.039, 0.01))
        kit.add(leg, 'soft', stud(centre.clone().addScaledVector(axis, 0.009), axis, 0.026, 0.026, 0.006))
      }
    }
  }
}
