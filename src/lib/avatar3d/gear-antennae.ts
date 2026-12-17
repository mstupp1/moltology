/** Fittings ride the same arc-length links as the antenna, even around a curl. */
import { BoxGeometry, CatmullRomCurve3, Quaternion, SphereGeometry, TorusGeometry } from 'three'
import { panel, roundedFrame, turned } from './gear-detail'
import { Kit, SIDES, v, type Tone } from './gear-kit'
import { loftDetail } from './loft'
import { alongY, placed } from './parts'
import { lookQuaternion, type Wearable } from './rig'

export function antennaGear(kit: Kit, wear: Wearable): void {
  const { motif, construction: n } = kit.visual
  const { thick: t, radiusAt, style } = wear.antenna
  const segments = Math.round(20 * loftDetail())
  for (const { s, tag } of SIDES) {
    const at = (u: number) => kit.rig.chainBoneAt(`antenna${tag}`, u)
    const curve = new CatmullRomCurve3(wear.antenna.path.map((p) => v(p.x * s, p.y, p.z)), false, 'centripetal')
    const length = curve.getLength()
    const sleeve = (u: number, profile: [number, number][], r: number, tone: Tone) => {
      const g = turned(profile, segments).scale(r, r, r)
      kit.addWorld(at(u), tone, placed(g, curve.getPointAt(u), alongY(curve.getTangentAt(u))))
    }
    // Flaring foot with an inset compression collar.
    const foot = 0.72 * t / length
    sleeve(foot, [[0.8, -0.94], [1.48, -0.88], [1.49, -0.56], [1.23, -0.32], [1.16, 0.93], [0.74, 0.96]], t, 'plate')
    sleeve(foot, [[1.19, 0.12], [1.34, 0.18], [1.37, 0.57], [1.28, 0.73], [1.1, 0.74]], t, 'trim')
    const panels = motif === 'panels'
    const crown = motif === 'crown'
    const beacon = style === 'beacon'
    const lure = kit.visual.key === 'lumen-antenna-tips'
    if (panels) {
      windows(kit, curve, at, s, wear.antenna)
    } else {
      const bands = n >= 3 ? [0.32, 0.51, 0.7] : n >= 1 ? [0.36, 0.61] : [0.46]
      for (const u of bands) {
        const r = radiusAt(u) + t * 0.21
        sleeve(u, [[0.62, -0.47], [1.06, -0.42], [1.18, -0.27], [1.14, 0.22], [1, 0.41], [0.6, 0.47]], r, lure ? 'accent' : 'trim')
      }
    }
    const end = curve.getPointAt(1)
    // A short or curling feeler has less room between the last bend and its own tip.
    const small = Math.min(t, length * (style === 'curl' ? 0.044 : 0.085))
    const r = beacon ? 2.06 * t : small * (lure ? 1.29 : panels ? 0.94 : 0.88 + 0.14 * n)
    const seat = 1 - Math.min(0.28, 1.52 * r / length)
    const dir = end.clone().sub(curve.getPointAt(seat)).normalize()
    const aim = alongY(dir)
    const bore = radiusAt(seat) / r
    const cup = turned([
      [bore * 0.7, -1.52], [bore + 0.17, -1.52], [bore + 0.21, -1.33],
      [0.78, -0.98], [0.95, -0.84], [1.1, -0.59], [1.1, -0.4], [0.88, -0.27],
    ], segments).scale(r, r, r)
    kit.addWorld(at(1), 'trim', placed(cup, end, aim))
    const flange = new TorusGeometry(1.046 * r, 0.123 * r, 6, segments).rotateX(Math.PI / 2).translate(0, -0.33 * r, 0)
    kit.addWorld(at(1), 'trim', placed(flange, end, aim))
    // Beacon antennae already have a luminous globe. Give them a coloured equator.
    const lens = beacon
      ? new TorusGeometry(r, 0.102 * r, 6, segments).rotateX(Math.PI / 2)
      : new SphereGeometry(r, segments, Math.round(12 * loftDetail())).scale(1, lure ? 1.48 : 1.08, 1)
    kit.addWorld(at(1), 'accent', placed(lens, end, aim))
    if (crown) {
      // A tulip setting around the lens, opening at the tips. Local y
      // runs along the last link so the three prongs stay evenly spaced.
      for (let i = 0; i < 3; i++) {
        const a = i * 2 * Math.PI / 3
        const petal = turned([[0.25, -0.51], [0.37, -0.1], [0.32, 0.36], [0.17, 0.86], [0, 1.44]], 10)
          .scale(r, r, 0.48 * r).rotateX(0.26).translate(0, 0, r).rotateY(a)
        kit.addWorld(at(1), 'trim', placed(petal, end, aim))
      }
    } else if (!panels && n >= 2) {
      // A concave reflector with a rolled lip, centre post and receiver.
      const u = 0.48
      const base = curve.getPointAt(u)
      const out = v(0.77 * s, 0.42, 0.84).normalize()
      const dish = turned([
        [0, -0.18], [0.69, -0.18], [0.69, 0.62], [1.27, 0.91], [1.85, 1.43],
        [1.96, 1.7], [1.91, 1.85], [1.76, 1.85], [1.12, 1.32], [0.25, 1.01],
        [0.16, 1.14], [0.15, 2.17], [0, 2.18],
      ], segments).scale(small, small, small)
      kit.addWorld(at(u), 'trim', placed(dish, base, alongY(out)))
      kit.addWorld(at(u), 'accent', placed(new SphereGeometry(small * 0.43, 12, 8), base.clone().addScaledVector(out, small * 2.27)))
    }
  }
}

/** Three mirrored panes per stalk, offset into different parts of the
 * orbit. Keep the contents facing forward even when the stalk doubles back. */
function windows(kit: Kit, curve: CatmullRomCurve3, at: (u: number) => string, s: number, antenna: Wearable['antenna']) {
  const { style, thick } = antenna
  const curl = style === 'curl'
  const short = style === 'beacon' || style === 'bolt'
  const size = Math.min(thick * 4.15, curve.getLength() * (curl ? 0.176 : 0.246))
  const stops = curl ? [0.22, 0.49, 0.75] : [0.29, 0.56, 0.83]
  for (let i = 0; i < stops.length; i++) {
    const u = stops[i]
    const bone = at(u)
    const p = curve.getPointAt(u)
    const w = size * [1, 0.94, 0.81][i]
    const h = w * 0.72
    const dx = short ? [0.97, 0.67, 1.13] : curl ? [1.13, -0.32, 1.08] : [0.98, -0.48, 0.48]
    const dy = short ? [-0.15, 0.16, 0.49] : curl ? [-0.02, 0.61, -0.03] : [-0.36, 0.56, 0.43]
    const centre = p.clone().add(v(s * dx[i], dy[i], i === 1 ? 0.15 : 0.34).multiplyScalar(size))
    const q = lookQuaternion(v(s * [0.34, -0.2, 0.42][i], 0.14, 1))
      .multiply(new Quaternion().setFromAxisAngle(v(0, 0, 1), s * [-0.14, 0.14, -0.21][i]))
    const place = (x: number, y: number) => centre.clone().add(v(x * w, y * h, 0).applyQuaternion(q))
    kit.addWorld(bone, 'glass', placed(panel(w, h, w * 0.064, w * 0.1, 1), centre, q))
    kit.addWorld(bone, 'trim', placed(roundedFrame(w, h, w * 0.1, w * 0.032), centre, q))
    const line = (x: number, y: number, width: number) => {
      kit.addWorld(bone, 'accent', placed(new BoxGeometry(w * width, w * 0.044, w * 0.076), place(x, y), q))
    }
    line(0, 0.21, 0.89)
    line(-0.05, -0.03, 0.63)
    line(-0.18, -0.25, 0.37)
    kit.addWorld(bone, 'accent', placed(new SphereGeometry(w * 0.054, 8, 6), place(-0.34, 0.35), q))
    if (i === 1) {
      const orbit = new TorusGeometry(0.77 * size, 0.018 * size, 6, 32)
      orbit.rotateX(1.01).rotateZ(-0.36 * s)
      kit.addWorld(bone, 'trim', placed(orbit, p))
    }
  }
}
