import { LatheGeometry, TorusGeometry, Vector2 } from 'three'
import { Kit, SIDES, stud, tube, v, type Tone } from './gear-kit'
import { loft, uprightFrame } from './loft'
import { panel, roundedFrame } from './gear-detail'
import { lookQuaternion, type Wearable } from './rig'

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
    // A separate, narrower stripe of rubber and transverse tread along
    // the edge. Even the lowest lug stops on the original ground plane.
    if (!sandal) {
      kit.add(foot, sneaker ? 'soft' : 'plate', last([
        [0.4 * sole, 0.987, 0.93, 0.51], [0.44 * sole, 1.009, 0.93, 0.51],
        [0.56 * sole, 1.009, 0.93, 0.51], [0.6 * sole, 0.987, 0.93, 0.51],
      ]).geometry)
      if (boot) {
        for (let i = 0; i < 7; i++) {
          const t = i / 6
          const half = width * (0.82 + 0.22 * Math.sin(t * Math.PI) + 0.069 * t)
          const tread = panel(half * 2, sole * 0.41, 0.102 * footLength, 0.003, 1)
          kit.add(foot, 'dark', tread.translate(0, -ankle + sole * 0.205, footLength * (1.07 * t - 0.29)))
        }
      }
    }
    if (sandal) {
      // One continuous strap over all three toes, with a second at the instep.
      for (const [z, height, span] of [[0.46, 0.98, 0.61], [0.15, 1.18, 0.55]]) {
        const path = Array.from({ length: 13 }, (_, i) => {
          const a = i / 12 * Math.PI
          return v(footWidth * span * Math.cos(a), sole - ankle + (height * ankle - sole) * Math.pow(Math.sin(a), 0.56), footLength * z)
        })
        for (const strand of [-1, 1]) {
          const twist = path.map((p, i) => p.clone().add(v(0, 0.006 * Math.cos(i * 1.4), strand * 0.011)))
          kit.add(foot, strand === 1 ? 'fabric' : 'seam', tube(twist, 0.012, 26))
        }
        for (const side of [-1, 1]) {
          const anchor = path[side === 1 ? 0 : 12]
          kit.add(foot, 'trim', stud(anchor.clone().add(v(0, 0.016, 0)), v(side, 0, 0), 0.018, 0.015))
        }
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
      // Recessed vents on two staggered rows across the toe.
      for (const row of [0, 1]) {
        const h = 1.03 + row * 0.178
        for (let j = -2; j <= 2 - row; j++) {
          const a = Math.PI / 2 + (j + row * 0.5) * 0.34
          const normal = upper.normal(upper.sAt((h - 1) * ankle), a)
          const rim = new TorusGeometry(0.013, 0.003, 5, 12)
          const p = at(h, a, 0.002)
          kit.add(foot, 'paint', rim.applyQuaternion(lookQuaternion(normal)).translate(p.x, p.y, p.z))
          kit.add(foot, 'dark', stud(p, normal, 0.012, 0.012, 0.002))
        }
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
      // Tucked seam below the fleece, a pull tab at the back, and a
      // curved line of stitching where the vamp joins the toe box.
      band('seam', [[0.655, -0.002], [0.648, 0.007], [0.626, 0.007], [0.619, -0.002]])
      const loop = roundedFrame(0.041, 0.081, 0.014, 0.008)
      kit.add(leg, 'plate', loop.translate(0, -shin * (top + (n >= 1 ? 0.2 : 0.06)), -r - 0.012))
      if (!heavy) {
        const seam = Array.from({ length: 25 }, (_, i) => {
          const a = Math.PI * i / 24
          return at(0.61 + 0.54 * Math.sin(a), a, 0.003)
        })
        kit.add(foot, 'seam', tube(seam, 0.004, 30))
        for (const a of [0, Math.PI]) {
          kit.add(leg, 'seam', tube([0.63, 0.77, 0.96].map(t => v(Math.cos(a) * (r + 0.003), -shin * t, 0)), 0.004, 8))
        }
      }
      if (n >= 2) {
        for (const t of [0.68, 0.82]) {
          band('dark', [[t + 0.04, -0.004], [t + 0.03, 0.012], [t - 0.03, 0.012], [t - 0.04, -0.004]])
          const axis = v(s * 0.8, 0, 0.6)
          kit.add(leg, 'soft', stud(axis.clone().multiplyScalar(r + 0.014).setY(-t * shin), axis, 0.026, 0.019, 0.009))
        }
      }
      if (heavy) {
        for (const a of [-0.69, 0, 0.69]) {
          const axis = v(Math.sin(a), 0.26, Math.cos(a)).normalize()
          const p = v(width * 0.73 * Math.sin(a), -ankle * 0.167, footLength * (0.332 + 0.48 * Math.cos(a)))
          kit.add(foot, 'dark', stud(p, axis, 0.012))
        }
        kit.add(foot, 'trim', last([
          [sole * 0.9, 0.8, 0.93, 0.08], [sole, 1.01, 1.14, 0.08], [ankle * 0.84, 1, 1.14, 0.08],
          [ankle * 1.08, 0.835, 1.08, 0.08], [ankle * 1.18, 0, 1, 0.08],
        ]).geometry)
      }
    } else {
      band('seam', [[top + 0.08, -0.005], [top + 0.07, 0.01], [top, 0.01], [top - 0.02, -0.003], [top, -0.045]])
      for (const sign of [-1, 1]) {
        const lace = (u: number, t: number) => v(r * Math.sin(u), -t * shin, r * Math.cos(u))
        const eyelet = v(Math.sin(sign * 0.56), 0, Math.cos(sign * 0.56))
        for (const t of [0.76, 0.865, 0.957]) {
          const p = lace(sign * 0.56, t).addScaledVector(eyelet, 0.005)
          const ring = new TorusGeometry(0.013, 0.004, 6, 12)
          kit.add(leg, 'seam', ring.applyQuaternion(lookQuaternion(eyelet)).translate(p.x, p.y, p.z))
        }
        for (const t of [0.76, 0.865]) {
          kit.add(leg, 'soft', tube([lace(sign * 0.56, t), lace(0, t + 0.05).add(v(0, 0, 0.014)), lace(-sign * 0.56, t + 0.1)], 0.01, 10))
        }
        kit.add(foot, 'soft', tube([at(1.12, Math.PI / 2 + sign * 0.46), at(1.2, Math.PI / 2, 0.014), at(1.3, Math.PI / 2 - sign * 0.46)], 0.01, 12))
      }
      kit.add(foot, 'seam', tube(ring(0.99, 0.41, Math.PI - 0.82), 0.005, 26))
      if (n >= 2) {
        const axis = v(s * 0.978, 0, 0.21).normalize()
        const centre = axis.clone().multiplyScalar(r).setY(-shin * 0.84)
        kit.add(leg, 'seam', stud(centre, axis, 0.039, 0.039, 0.01))
        kit.add(leg, 'soft', stud(centre.clone().addScaledVector(axis, 0.009), axis, 0.026, 0.026, 0.006))
      }
    }
  }
}
