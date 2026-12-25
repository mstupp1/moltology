/**
 * Plate armour for the trunk and shoulders. A cuirass is beaten out over the same dress form the
 * garments use, so it is one smooth shape on every build: a breastplate with a keel and swells,
 * narrower lames overlapping down to the waist, and rolled edges. Pauldrons are caps centred on
 * the shoulder joint, so they turn with the arm without cutting into the plate.
 */
import { CatmullRomCurve3, LatheGeometry, TubeGeometry, Vector2, Vector3, type BufferGeometry } from 'three'
import { panel, turned } from './gear-detail'
import { loop } from './gear-fit'
import { Kit, SIDES, above, fromFront, onBody, smooth, stud, v, within, type Tone } from './gear-kit'
import { loftDetail } from './loft'
import { placed, spike, surfacePatch } from './parts'
import { lookQuaternion, type Wearable } from './rig'
import { SWIMMERETS } from './species'
import { collarLine, dressForm } from './tailoring'

const PI = Math.PI
const TAU = PI * 2
const FRONT = v(0, 0, 1)
const path = (n: number, point: (t: number) => Vector3) => Array.from({ length: n + 1 }, (_, i) => point(i / n))
/** Trim rails are thin and there are many of them, so they are drawn six-sided and only as finely as they bend. */
const rail = (points: Vector3[], r: number, segments: number, closed = false) => {
  const smoothness = Math.max(8, Math.round(segments * loftDetail()))
  return new TubeGeometry(new CatmullRomCurve3(points, closed), smoothness, r, 6, closed)
}
const bump = (x: number, at: number, wide: number) => Math.exp(-(((x - at) / wide) ** 2))

/** An octagonal bezel with a bevel on both edges and a small inset lens. The skirt
 * sinks below the mounting point so the fitting seats on a curved plate. */
export function inset(kit: Kit, bone: string, mount: { at: Vector3; normal: Vector3 }, width: number, height: number, world = true) {
  const { at, normal } = mount
  const depth = width * 0.43
  const rim = new LatheGeometry([
    new Vector2(0.9, -1), new Vector2(1, 0.2), new Vector2(0.86, 0.86),
    new Vector2(0.67, 1), new Vector2(0.55, 0.62), new Vector2(0.55, 0),
  ], 8)
  rim.rotateX(Math.PI / 2).scale(width, height, depth)
  const lens = stud(at.clone().addScaledVector(normal, 0.56 * depth), normal, width * 0.62, height * 0.62, depth * 0.72)
  const seat = placed(rim, at, lookQuaternion(normal))
  if (world) {
    kit.addWorld(bone, 'trim', seat)
    kit.addWorld(bone, 'accent', lens)
  } else {
    kit.add(bone, 'trim', seat)
    kit.add(bone, 'accent', lens)
  }
}

export function cuirass(kit: Kit, wear: Wearable): void {
  const { motif, construction: n } = kit.visual
  const { bottom, belt, bone: hips } = wear.torso
  const chest = wear.head.bone
  const crab = wear.race === 'crab'
  // The little legs and swimmerets under the plate fold away, as they do under a jacket.
  for (const { tag } of SIDES) {
    for (let i = 0; i < SWIMMERETS.length; i++) kit.tuck(`swimmeret${i}${tag}`)
    for (const leg of [1, 2]) kit.tuck(`sideLeg${leg}a${tag}`)
  }
  const hem = crab ? Math.min(bottom, belt) - 0.03 : belt + 0.03
  const collar = collarLine(wear).y
  const form = dressForm(wear, collar, hem)
  const front = form.at(0, 1).y - hem
  const weigh = (p: Vector3): [string, number][] => {
    const up = smooth(hem + front * 0.1, hem + front * 0.72, p.y)
    return [[chest, up], [hips, 1 - up]]
  }
  const add = (tone: Tone, g: BufferGeometry) => kit.addBending(tone, g, weigh)
  const cols = Math.round(68 * loftDetail())

  // The breastplate ends in a shallow point; the lames continue its line to the waist.
  const lames = motif === 'rib' ? 3 : 2
  const split = motif === 'rib' ? 0.56 : crab ? 0.44 : 0.4
  const angle = (u: number) => (2 * u - 1) * PI
  const edge = (phi: number) => split - 0.075 * bump(Math.abs(phi), 0, 0.42) - 0.05 * bump(Math.abs(phi), PI, 0.5)
  const swell = (phi: number, t: number) => {
    const a = Math.abs(phi > PI ? phi - TAU : phi)
    const k = Math.sin(PI * Math.min(1, Math.max(0, (t - split) / (1 - split))) ** 0.8)
    // A raised keel with a swell either side in front, a spine and shoulder blades behind.
    return 0.014 * bump(a, 0, 0.075) + k * (0.036 * bump(a, 0.54, 0.33) + 0.027 * bump(a, PI - 0.55, 0.34) + 0.012 * bump(a, PI, 0.09))
  }
  const plate = (phi: number, t: number, lift = 0) => form.at(phi, t, 0.012 + swell(phi, t) + lift)
  // The neckline dips to the keel and is cut away under each arm.
  const neckline = (phi: number) => {
    const a = Math.abs(phi > PI ? phi - TAU : phi)
    return 1 - 0.1 * bump(a, 0, 0.5) - (crab ? 0.1 : 0.17) * bump(a, crab ? 1.42 : 1.5, 0.3)
  }
  const breast = (u: number, w: number) => {
    const phi = angle(u)
    const lo = edge(phi)
    // The lower edge kicks out over the first lame and the neck rolls inward.
    return plate(phi, lo + (neckline(phi) - lo) * w, 0.009 * (1 - smooth(0, 0.1, w)) - 0.004 * smooth(0.93, 1, w))
  }
  add('plate', loop(breast, cols, 12, FRONT))
  add('dark', loop((u, w) => plate(angle(u), neckline(angle(u)), -0.1 * w), cols, 1, v(0, 1, 0)))
  const ring = (point: (phi: number) => Vector3) => path(44, (u) => point(u * TAU)).slice(1)
  add('trim', rail(ring((phi) => plate(phi, neckline(phi) - 0.004, 0.001)), 0.0125, 66, true))
  add('trim', rail(ring((phi) => plate(phi, edge(phi > PI ? phi - TAU : phi), 0.01)), 0.0085, 66, true))
  for (let i = 0; i < lames; i++) {
    const top = 1 - i / lames
    const low = 1 - (i + 1) / lames
    const lame = (u: number, w: number) => {
      const phi = angle(u)
      const at = low + (top - low + (i ? 0.12 : 0.2)) * w
      // Each lame tucks under the one above and flares at its own lower lip.
      return form.at(phi, Math.max(0, edge(phi) * at), 0.013 - 0.012 * w + 0.006 * bump(Math.abs(phi), 0, 0.08))
    }
    add('plate', loop(lame, cols, 3, FRONT))
    add(n >= 1 ? 'trim' : 'plate', rail(ring((phi) => lame(((phi > PI ? phi - TAU : phi) / PI + 1) / 2, 0)), i === lames - 1 ? 0.0085 : 0.0055, 66, true))
  }

  const line = (tone: Tone, r: number, steps: number, point: (t: number) => Vector3) => add(tone, rail(path(steps, point), r, steps))
  // Trim down the keel, narrowing to the point of the plate.
  const keel = (t: number, side: number) => plate(side * (0.052 - 0.03 * t), 0.885 + (edge(0) + 0.03 - 0.885) * t, 0.004)
  add('trim', surfacePatch((u, t) => keel(t, 2 * u - 1), v(0, 0, 1), 4, 14))
  for (const { s } of SIDES) {
    // A chased line follows the outline of the plate a finger's width in.
    line('trim', 0.0042, 26, (t) => {
      const phi = s * (0.13 + 1.02 * smooth(0, 1, Math.min(1, t * 1.6)))
      const high = neckline(phi) - 0.075
      return plate(phi, t < 0.625 ? high : high - (high - edge(phi) - 0.085) * ((t - 0.625) / 0.375), 0.002)
    })
    // The back carries the same line, down either side of the spine.
    line('trim', 0.0042, 22, (t) => plate(PI - s * (0.16 + 0.86 * Math.sin(PI * 0.5 * t)), 0.9 - (0.86 - edge(PI)) * t ** 1.6, 0.002))
    if (motif === 'vent') {
      // Three raked louvres, dark inside with a lit edge.
      for (let i = 0; i < 3; i++) {
        const slot = (t: number, d: number) => plate(s * (0.34 + i * 0.215 + 0.1 * t), 0.835 - 0.27 * t + d, 0.0035)
        line('dark', 0.0125, 6, (t) => slot(t, 0))
        line('accent', 0.0052, 6, (t) => slot(0.06 + 0.88 * t, 0).add(v(s * 0.003, -0.002, 0.0095)))
      }
    } else if (motif === 'rib') {
      for (let i = 0; i < 3; i++) {
        const y = 0.86 - i * 0.095
        line('trim', 0.0062, 12, (t) => plate(s * (0.12 + (1.02 - i * 0.11) * t), y - 0.05 * t, 0.003))
      }
      line('accent', 0.0048, 10, (t) => plate(s * (0.14 + 0.66 * t), 0.8125 - 0.04 * t, 0.004))
    } else {
      // A pair of inlaid sweeps under the swell of the chest.
      for (const i of n >= 2 ? [0, 1] : [0]) {
        line('accent', 0.0054 - i * 0.0012, 14, (t) => plate(s * (0.2 + (0.72 - i * 0.16) * t), 0.665 - i * 0.07 + 0.16 * t * t, 0.003))
      }
    }
    // Hinges where the breast and back plates meet.
    for (const t of [0.74, 0.54]) {
      const p = plate(s * 1.62, t, 0.004)
      const facing = v(s, 0, 0)
      add('trim', placed(panel(0.052, 0.026, 0.012, 0.005, 1), p, lookQuaternion(facing)))
    }
    for (const a of [0.86, 2.3]) {
      const at = plate(s * a, neckline(a) - 0.036, 0.004)
      add('trim', stud(at, form.normal(s * a, 0.945), 0.0115))
    }
  }
  line('trim', 0.0078, 14, (t) => plate(PI, 0.97 + (edge(PI) + 0.03 - 0.97) * t, 0.003))
  if (n >= 2) {
    const size = (0.041 + n * 0.0035) * (crab ? 0.8 : 1)
    const t = crab ? 0.68 : 0.7
    // Behind the lens, a collar of trim so it reads as set into the keel.
    const at = plate(0, t, 0.004)
    add('trim', stud(at, v(0, 0, 1), size * 1.22, size * 1.42, 0.011))
    inset(kit, chest, { at: at.add(v(0, 0, 0.012)), normal: v(0, 0, 1) }, size, size * 1.2)
  }

  if (crab) backShell(kit, wear, collar)
  else if (n >= 3) {
    // A gorget stands round the back of the neck.
    const rise = 0.052
    const stand = (u: number, w: number) => {
      const x = 2 * u - 1
      return plate(PI + x * 1.75, 1, 0.006 + 0.016 * w).add(v(0, rise * w * (1 - 0.7 * x * x), 0))
    }
    kit.addWorld(chest, 'plate', surfacePatch(stand, v(0, 0, -1), 48, 4))
    kit.addWorld(chest, 'trim', rail(path(48, (u) => stand(u, 1)), 0.0085, 48))
  }
  pauldrons(kit, wear)
}

/**
 * On a crab the shell is most of the body, so the plate carries on over its flanks and back,
 * spines and all, framing the face with one rolled edge.
 */
function backShell(kit: Kit, wear: Wearable, collar: (phi: number) => number): void {
  const { loft, bone, top, eyeY, eyeRadius } = wear.head
  const lift = 0.026
  const lo = collar(PI) - 0.13
  const hi = top - 0.085
  // The front edge leans back from the brow to the jaw, clear of the eyes and the mouth.
  const brow = 1.14
  const front = (y: number) => brow + 0.12 * smooth(eyeY + eyeRadius, hi, y) - 0.05 * smooth(eyeY, lo, y)
  kit.puff(bone, 'plate', (_p, w) => {
    const phi = fromFront(loft, w)
    return lift * Math.min(above(phi, front(w.y), 0.1), within(w.y, lo, hi, 0.045))
  })
  // The bearing of a point on a boxy shell differs from its loft angle. Seat the piping on the
  // same bearing that cut the plate.
  const seat = (phi: number, y: number, off = 0) => {
    let angle = phi
    for (let i = 0; i < 4; i++) angle += phi - fromFront(loft, onBody(loft, y, angle).at)
    return onBody(loft, y, angle, lift * 0.62 + off).at
  }
  const mirror = (p: Vector3, s: number) => (s < 0 ? v(-p.x, p.y, p.z) : p)
  for (const { s } of SIDES) {
    const edge = path(20, (t) => {
      const y = lo + 0.05 + (hi - 0.012 - lo - 0.05) * t
      return mirror(seat(front(y) + 0.012, y), s)
    })
    kit.addWorld(bone, 'trim', rail(edge, 0.0115, 24))
    kit.addWorld(bone, 'accent', rail(path(14, (t) => {
      const y = eyeY - eyeRadius * 1.1 + eyeRadius * 2 * t
      return mirror(seat(front(y) + 0.115, y, 0.0115), s)
    }), 0.0062, 14))
    for (const y of [eyeY - eyeRadius * 1.5, eyeY + eyeRadius * 1.25]) {
      const p = mirror(seat(front(y) + 0.11, y, 0.008), s)
      kit.addWorld(bone, 'trim', stud(p, v(p.x, 0, p.z).normalize(), 0.0165))
    }
  }
  const from = front(hi) + 0.012
  kit.addWorld(bone, 'trim', rail(path(56, (t) => {
    const phi = from + (TAU - 2 * from) * t
    return mirror(seat(phi > PI ? TAU - phi : phi, hi - 0.006), phi > PI ? -1 : 1)
  }), 0.0105, 56))
  // A spine down the middle of the back, from the crown to the collar.
  kit.addWorld(bone, 'trim', rail(path(16, (t) => seat(PI, hi - 0.01 + (lo + 0.06 - hi) * t, 0.007)), 0.011, 18))
  for (const { s } of SIDES) {
    kit.addWorld(bone, 'trim', rail(path(16, (t) => mirror(seat(PI - 0.5 - 0.12 * Math.sin(PI * t), hi - 0.012 + (lo + 0.07 - hi) * t, 0.0085), s)), 0.0055, 16))
  }
}

/**
 * Overlapping shoulder caps, more of them as the piece gets grander, with a bracer on the best.
 * The arms leave the body sideways, so each cap's crown points up and outward from the joint and
 * the smaller ones step down along the upper arm.
 */
function pauldrons(kit: Kit, wear: Wearable): void {
  const { construction: n } = kit.visual
  const { radius: r, fore } = wear.arm
  const crab = wear.race === 'crab'
  const R = r * (crab ? 1.72 : 2.2)
  const segments = Math.round(24 * loftDetail())
  for (const { s, tag } of SIDES) {
    const arm = `arm${tag}`
    const local = kit.rig.restWorldOf(arm).quaternion.clone().invert()
    const crown = v(s * 0.5, 0.86, 0.06).normalize().applyQuaternion(local)
    const turn = lookQuaternion(FRONT.clone().applyQuaternion(local), crown)
    const count = n >= 3 ? 3 : n >= 1 ? 2 : 1
    const mount = (tone: Tone, g: BufferGeometry, step = 0) => kit.add(arm, tone, placed(g, v(0, -(0.24 + step * 0.42) * R, 0), turn))
    for (let i = 0; i < count; i++) {
      const size = R * (1.1 - 0.1 * i)
      const to = 1.36 + 0.1 * i
      const profile = Array.from({ length: 10 }, (_, k): [number, number] => {
        const a = (to * k) / 9
        // The lip flares a touch so each cap stands off the one below.
        return [(size + 0.01 * smooth(0.78, 1, k / 9)) * Math.sin(a), size * 0.96 * Math.cos(a)]
      })
      const [lipR, lipY] = profile[9]
      profile.push([lipR - 0.007, lipY - 0.005], [lipR - 0.016, lipY + 0.008])
      mount('plate', turned(profile.reverse(), segments), i)
      mount('trim', turned([[lipR - 0.004, lipY - 0.008], [lipR + 0.006, lipY - 0.005], [lipR + 0.007, lipY + 0.004], [lipR - 0.003, lipY + 0.009]], segments), i)
    }
    const top = R * 1.1
    if (n >= 1) {
      // A raised rib over the crown, front to back.
      mount('trim', rail(path(14, (t) => {
        const a = -1.25 + 2.5 * t
        return v(0, 0.96 * Math.cos(a), Math.sin(a)).multiplyScalar(top + 0.002)
      }), 0.0068, 16))
    }
    const pole = v(0, top * 0.96, 0)
    const up = v(0, 1, 0)
    if (n === 2 || n === 3) {
      mount('trim', stud(pole, up, 0.027, undefined, 0.012))
      mount('accent', stud(pole.clone().add(v(0, 0.007, 0)), up, 0.0155, undefined, 0.011))
    }
    if (n === 4) {
      mount('trim', turned([[0.034, -0.008], [0.044, 0.002], [0.038, 0.013], [0.026, 0.02]], 18).translate(0, pole.y, 0))
      mount('trim', spike(0.115, 0.028).translate(0, pole.y + 0.008, 0))
    }
    if (n >= 3) {
      const sleeve = (tone: Tone, rows: [number, number][]) => kit.add(`forearm${tag}`, tone, turned(rows.map(([y, w]) => [r * w, -fore * y]), segments))
      sleeve('plate', [[0.58, 1.12], [0.56, 1.27], [0.36, 1.34], [0.2, 1.42], [0.18, 1.2]])
      sleeve('trim', [[0.6, 1.14], [0.59, 1.31], [0.54, 1.32], [0.53, 1.2]])
      sleeve('trim', [[0.235, 1.3], [0.225, 1.46], [0.17, 1.47], [0.155, 1.16]])
      sleeve('accent', [[0.415, 1.29], [0.41, 1.36], [0.375, 1.37], [0.37, 1.3]])
    }
  }
}
