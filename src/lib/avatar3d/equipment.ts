/**
 * Equipment. Armour is not a separate model laid over the character: each plate is the body's
 * own surface pushed out a little and trimmed to shape, so it fits every species, build, head
 * shape and claw style without per-item fitting. Fittings (rims, bolts, seams, crests) are
 * small parts placed on that same surface. Every piece rides the bone under it, so it moves
 * with poses.
 *
 * Items come from the 2D catalog (`EQUIPMENT_VISUALS`): category picks the builder, motif and
 * construction level pick the details, and the three colours become the three materials.
 */
import { BufferGeometry, LatheGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three'
import { getEquipmentVisual } from '../avatar/equipment'
import type { EquippedAppearance } from '../character-appearance'
import { parseVariantKey } from '../gear-variants'
import { GEAR_PIECE_BY_KEY } from '../gear/catalog'
import type { GearShape } from '../gear/types'
import { equipAccessory, equipHat, type GearItem } from './gear'
import { Kit, SIDES, above, below, fromFront, onBody, piping, seam, smooth, stud, tube, v, within, type Tone } from './gear-kit'
import { cape, garment, lanyard, scarf, stole } from './gear-cloth'
import { antennaGear } from './gear-antennae'
import { shoes } from './gear-shoes'
import { heldProp } from './gear-props'
import { alongY, placed, spike, surfacePatch } from './parts'
import { panel, roundedFrame, turned } from './gear-detail'
import { loftDetail, type Loft } from './loft'
import { lookQuaternion, type Rig, type Wearable } from './rig'

/** An octagonal bezel with a bevel on both edges and a small inset lens. The skirt
 * sinks below the mounting point so the fitting seats on a curved plate. */
function inset(kit: Kit, bone: string, mount: { at: Vector3; normal: Vector3 }, width: number, height: number, world = true) {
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

function torsoArmour(kit: Kit, wear: Wearable): void {
  const { loft: host, bone, top, bottom } = wear.torso
  const { motif, construction: n } = kit.visual
  const lift = 0.036
  const crab = wear.race === 'crab'
  // A lobster wears a cuirass that dips to a point in front; a crab wears a plate under its shell.
  const reach = crab ? 1.25 : Math.PI
  const hem = (phi: number) => (crab ? bottom : bottom - 0.06 * (1 - smooth(0, 0.7, phi)))
  kit.puff(bone, 'plate', (_p, w) => {
    const phi = fromFront(host, w)
    return lift * Math.min(within(w.y, hem(phi), top, 0.03), crab ? below(phi, reach, 0.18) : 1)
  })
  const span = crab ? reach - 0.2 : Math.PI
  const hemPts: Vector3[] = []
  for (let i = -20; i < (crab ? 21 : 20); i++) {
    const phi = (i / 20) * span
    hemPts.push(onBody(host, hem(Math.abs(phi)) + 0.012, phi, lift * 0.75).at)
  }
  kit.addWorld(bone, 'trim', crab ? tube(hemPts, 0.011, 48) : piping(hemPts, 0.011))

  // Keep the ribs inside the breastplate even on a crab's much shorter torso.
  const spanY = top - (crab ? wear.torso.belt + 0.025 : bottom)
  const mid = top - spanY / 2
  // A turned neckline sweeps from the central keel to the side fasteners.
  // Dip under the chin on short crab torsos.
  const fastener = Math.min(1.15, reach - 0.25)
  const yoke = Array.from({ length: 21 }, (_, i) => {
    const u = (i - 10) / 10
    const t = Math.abs(u)
    const dip = 0.05 + 0.01 * t - 0.02 * Math.sin(Math.PI * t)
    return onBody(host, top - dip, u * fastener, lift).at
  })
  kit.addWorld(bone, 'trim', tube(yoke, crab ? 0.009 : 0.013, 32))
  // A folded side flange closes the edge of the chest plate. The
  // supporting rail on the back remains visible when the wearer turns.
  for (const { s } of SIDES) {
    const side = (t: number) => onBody(host, top - 0.059 - (top - bottom - 0.084) * t,
      s * (fastener - (crab ? 0.078 : 0.24) * t), lift + 0.002)
    const rail = Array.from({ length: 10 }, (_, i) => side(i / 9).at)
    kit.addWorld(bone, 'trim', tube(rail, 0.008, 13))
    const rivet = side(0.88)
    kit.addWorld(bone, 'trim', stud(rivet.at, rivet.normal, 0.013))
    if (!crab) {
      const back = [0, 0.25, 0.5, 0.75, 1].map(t =>
        onBody(host, top - 0.049 - (top - bottom - 0.076) * t, s * (1.96 + 0.94 * t), lift).at)
      kit.addWorld(bone, 'trim', tube(back, 0.009, 17))
    }
  }
  if (motif === 'rib') {
    for (let i = 0; i < 3; i++) {
      const y = top - 0.07 - i * ((top - bottom - 0.1) / 2.4)
      kit.addWorld(bone, 'trim', seam(host, [y, -span * 0.52], [y, span * 0.52], lift, 0.012, 14))
    }
  } else {
    // Keel down the front.
    kit.addWorld(bone, 'trim', seam(host, [top - 0.05, 0], [hem(0) + 0.03, 0], lift * 0.9, 0.024 + n * 0.002, 8))
  }
  for (const { s } of SIDES) {
    if (motif === 'vent') {
      for (let i = 0; i < 4; i++) {
        const phi = s * (0.42 + i * 0.16)
        const start = crab ? top - 0.058 : mid + 0.05
        const slot = [0, 0.5, 1].map(t => onBody(host, start - (start - mid + 0.03) * t, phi + s * t * 0.05, lift).at)
        kit.addWorld(bone, 'dark', tube(slot, 0.014, 7))
        const slit = slot.map(p => p.clone().add(v(s * 0.007, 0, 0.01)))
        kit.addWorld(bone, 'accent', tube(slit, 0.006, 7))
      }
    } else {
      for (let i = 0; i < 3; i++) {
        const y = top - spanY * (crab ? 0.41 + i * 0.17 : 0.32 + i * 0.2)
        const end = s * (0.94 - i * 0.09)
        kit.addWorld(bone, 'accent', seam(host, [y, s * 0.3], [y - spanY * 0.1, end], lift + 0.001, n > 2 ? 0.008 : 0.006, 5))
      }
    }
    const bolt = onBody(host, top - 0.06, s * fastener, lift)
    kit.addWorld(bone, 'trim', stud(bolt.at, bolt.normal, 0.016))
  }
  if (n >= 2) {
    const size = (0.038 + n * 0.004) * (crab ? 0.77 : 1)
    inset(kit, bone, onBody(host, top - spanY * 0.43, 0, lift + 0.018), size, size * 1.2)
  }

  if (crab) {
    // Rim guards on the shell's flanks, clear of the face.
    const shell = wear.head.loft
    kit.puff(wear.head.bone, 'plate', (_p, w) => 0.026 * Math.min(within(fromFront(shell, w), 1.02, 2.35, 0.14), within(w.y, wear.head.eyeY - 0.36, wear.head.top - 0.07, 0.05)))
    for (const { s } of SIDES) {
      kit.addWorld(wear.head.bone, 'accent', seam(shell, [wear.head.top - 0.13, s * 1.2], [wear.head.eyeY - 0.26, s * 1.32], 0.028, 0.008, 8))
      const bolt = onBody(shell, wear.head.eyeY - 0.02, s * 1.18, 0.026)
      kit.addWorld(wear.head.bone, 'trim', stud(bolt.at, bolt.normal, 0.02))
    }
  }

  // Heavier construction adds shoulder caps, then bracers, then collar fins.
  const r = wear.arm.radius
  if (n >= 1) {
    for (const { s, tag } of SIDES) {
      kit.puff(`arm${tag}`, 'plate', (p) => (0.02 + n * 0.003) * above(p.y, -r * 1.7, r * 0.5))
      const binding = new TorusGeometry(r * 1.13 + 0.016 + n * 0.003, 0.008, 6, 24)
      kit.add('arm' + tag, 'trim', binding.rotateX(Math.PI / 2).translate(0, -r * 1.25, 0))
      if (n >= 2) kit.add(`arm${tag}`, 'trim', stud(v(s * r * 0.5, r * 1.45, 0), v(s * 0.35, 1, 0), 0.02 + n * 0.003))
      if (n >= 3) {
        kit.puff(`forearm${tag}`, 'plate', (p) => 0.016 * within(p.y, -wear.arm.fore * 0.72, -wear.arm.fore * 0.2, 0.025))
        const ring = new TorusGeometry(r * 1.22, 0.007, 8, 24)
        ring.rotateX(Math.PI / 2)
        ring.translate(0, -wear.arm.fore * 0.46, 0)
        kit.add(`forearm${tag}`, 'accent', ring)
      }
      if (n === 4) kit.add(`arm${tag}`, 'trim', placed(spike(0.15, 0.036), v(s * r * 0.2, r * 1.2, -r * 0.6), alongY(v(s * 0.45, 1, -0.35))))
    }
  }
}

/** Measure a taut belt round the dressed waist. Each direction gives a
 * supporting line outside the shell, belly, coat skirt and raised fasteners.
 * Intersecting those lines with a ray gives the radius for any fitting. */
function waist(kit: Kit, wear: Wearable, half: number) {
  const { bone, belt: y, loft } = wear.torso
  const centre = loft.key(loft.sAt(y)).z ?? 0
  const planes = Array.from({ length: 32 }, (_, i) => {
    const angle = i * Math.PI / 16
    return { x: Math.sin(angle), z: Math.cos(angle), distance: 0 }
  })
  kit.eachTorsoPoint(bone, (p) => {
    if (Math.abs(p.y - y) > half + 0.006) return
    for (const a of planes) a.distance = Math.max(a.distance, a.x * p.x + a.z * (p.z - centre))
  })
  const radius = (x: number, z: number) => {
    let r = Infinity
    for (const a of planes) {
      const cos = a.x * x + a.z * z
      if (cos > 0) r = Math.min(r, (a.distance + 0.012) / cos)
    }
    return r
  }
  const mount = (phi: number, dy = 0, lift = 0) => {
    const normal = v(Math.sin(phi), 0, Math.cos(phi))
    const at = v(0, y + dy, centre).addScaledVector(normal, radius(normal.x, normal.z) + lift)
    return { at, normal }
  }
  const strap = (tone: Tone) => {
    const profile = [[-0.045, -half], [-0.006, -half], [0, -half + 0.006], [0, half - 0.006], [-0.006, half], [-0.045, half]]
    const band = new LatheGeometry(profile.map(([dr, h]) => new Vector2(1 + dr, h)), 48)
    const pos = band.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const angle = Math.floor(i / profile.length) * Math.PI / 24
      const p = mount(angle, pos.getY(i), profile[i % profile.length][0]).at
      pos.setXYZ(i, p.x, p.y, p.z)
    }
    band.computeVertexNormals()
    kit.addWorld(bone, 'plate', band)
    for (const edge of [half - 0.006, -half + 0.006]) {
      const pts = Array.from({ length: 48 }, (_, i) => mount(i * Math.PI / 24, edge).at)
      kit.addWorld(bone, tone, piping(pts, tone === 'trim' ? 0.007 : 0.003))
    }
  }
  return { mount, strap }
}

function belt(kit: Kit, wear: Wearable): void {
  const { bone } = wear.torso
  const { motif, construction: n } = kit.visual
  if (motif === 'cord') return cordSash(kit, wear)
  if (motif === 'dress') return dressBelt(kit, wear)
  if (motif === 'buckle') return dressBelt(kit, wear, true)
  if (motif === 'lanyard') return lanyard(kit, wear)
  if (motif === 'scarf') return scarf(kit, wear)
  if (motif === 'cape') return cape(kit, wear)
  if (motif === 'stole') return stole(kit, wear)
  if (motif === 'lifting' || motif === 'weights') return utilityBelt(kit, wear, motif === 'weights')
  const half = 0.036 + n * 0.003
  const { mount, strap } = waist(kit, wear, half)
  strap('trim')
  const front = mount(0)
  // A shaped clasp underneath the jewel, with keepers either side.
  const shield = panel(0.132 + n * 0.013, 2 * half - 0.002, 0.018, 0.016, 1)
  kit.addWorld(bone, 'plate', placed(shield, front.at, lookQuaternion(front.normal)))
  front.at.addScaledVector(front.normal, 0.01)
  const size = 0.05 + n * 0.005
  inset(kit, bone, front, size, size * 0.95)
  for (const { s } of SIDES) {
    const loop = mount(s * (motif === 'vent' ? 1.01 : 0.58), 0, 0.004)
    kit.addWorld(bone, 'trim', placed(panel(0.018, half * 2.21, 0.017, 0.006, 1), loop.at, lookQuaternion(loop.normal)))
    const bolt = mount(s * 0.85)
    kit.addWorld(bone, 'trim', stud(bolt.at, bolt.normal, 0.013))
    if (motif === 'vent') {
      for (const phi of [0.46, 0.6]) kit.addWorld(bone, 'accent', tube([mount(s * phi, half * 0.5).at, mount(s * phi, -half * 0.5).at], 0.006, 8))
    }
    if (n >= 2) {
      const side = mount(s * 1.3, n === 4 ? -0.012 : 0)
      kit.addWorld(bone, 'plate', stud(side.at, side.normal, n === 4 ? 0.05 : 0.038, n === 4 ? 0.062 : 0.048, 0.022))
      kit.addWorld(bone, 'accent', stud(side.at.clone().addScaledVector(side.normal, 0.017), side.normal, 0.008, 0.026, 0.008))
    }
    if (n === 3) kit.addWorld(bone, 'accent', tube([mount(s * 0.36, half * 0.6).at, mount(s * 0.25, half * 0.15).at, mount(s * 0.14, -half * 0.3).at], 0.006, 10))
  }
}

// A double-prong steel buckle on thick leather or a quick-release brass
// clasp between lead weights. Both use the actual dressed waist.
function utilityBelt(kit: Kit, wear: Wearable, dive: boolean) {
  const { bone } = wear.torso
  const { mount, strap } = waist(kit, wear, dive ? 0.041 : 0.057)
  strap(dive ? 'seam' : 'dark')
  const fit = (tone: Tone, g: BufferGeometry, phi: number, lift: number, dy = 0) => {
    const p = mount(phi, dy, lift)
    kit.addWorld(bone, tone, placed(g, p.at, lookQuaternion(p.normal)))
  }
  if (dive) {
    fit('trim', panel(0.131, 0.09, 0.038, 0.013), 0, 0.012)
    fit('dark', panel(0.078, 0.048, 0.012, 0.009), 0, 0.033)
    fit('trim', panel(0.061, 0.031, 0.01, 0.005), 0, 0.04)
    for (const { s } of SIDES) {
      for (const a of [0.71, 1.32, 1.98, 2.62]) {
        fit('plate', panel(0.099, 0.125, 0.061, 0.014), s * a, 0.024)
        for (const y of [-0.038, 0.038]) fit('dark', panel(0.062, 0.011, 0.007, 0.004, 1), s * a, 0.054, y)
      }
    }
    return
  }
  fit('trim', roundedFrame(0.135, 0.119, 0.019, 0.009), 0, 0.015)
  fit('plate', panel(0.028, 0.132, 0.024, 0.007), 0.48, 0.009)
  for (const dy of [-0.024, 0.024]) {
    fit('trim', panel(0.092, 0.009, 0.012, 0.004, 1), 0.14, 0.023, dy)
    for (const a of [-0.51, -0.69, -0.87, -1.05]) {
      const p = mount(a, dy, 0.002)
      kit.addWorld(bone, 'dark', stud(p.at, p.normal, 0.009))
    }
  }
}

/** Two cords twisted round the waist, knotted at the left hip, the ends left hanging with tassels. */
function cordSash(kit: Kit, wear: Wearable): void {
  const { bone } = wear.torso
  const { mount } = waist(kit, wear, 0.022)
  for (const k of [0, Math.PI]) {
    const pts: Vector3[] = []
    for (let i = 0; i <= 160; i++) {
      const phi = Math.PI - (i / 160) * Math.PI * 2
      const twist = phi * 9 + k
      pts.push(mount(phi, 0.011 * Math.sin(twist), 0.007 * Math.cos(twist)).at)
    }
    kit.addWorld(bone, k ? 'seam' : 'fabric', piping(pts.slice(1, -1).filter((_, i) => i % 2 === 0), 0.011))
  }
  const knot = mount(0.75, 0, 0.01)
  kit.addWorld(bone, 'fabric', stud(knot.at, knot.normal, 0.03, 0.028, 0.026))
  for (const [dphi, len] of [[-0.05, 0.2], [0.07, 0.16]]) {
    const pts = [0, 0.5, 1].map((t) => mount(0.75 + dphi * (1 + t), -0.02 - len * t, 0.013 + t * 0.015).at)
    kit.addWorld(bone, 'fabric', tube(pts, 0.009, 16))
    const end = pts[2]
    kit.addWorld(bone, 'trim', placed(turned([[0.009, -0.018], [0.014, -0.014], [0.013, 0], [0.006, 0.003]], 12), end))
    for (let i = 0; i < 7; i++) {
      const a = i * 2 * Math.PI / 7
      const strand = [0, 0.35, 1].map(t => end.clone().add(v(
        (0.006 + 0.012 * t) * Math.sin(a), -0.013 - 0.047 * t, (0.006 + 0.012 * t) * Math.cos(a))))
      kit.addWorld(bone, 'soft', tube(strand, 0.007, 5))
    }
  }
}

/**
 * A slim leather dress belt with a plain rectangular frame buckle in front. `wide`: a broad
 * pilgrim belt with a big square buckle.
 */
function dressBelt(kit: Kit, wear: Wearable, wide = false): void {
  const { bone } = wear.torso
  const half = wide ? 0.045 : 0.024
  const { mount, strap } = waist(kit, wear, half)
  strap('seam')
  const front = mount(0, 0, 0.008)
  const q = lookQuaternion(front.normal)
  const w = wide ? 0.13 : 0.085
  const h = wide ? 0.12 : 0.07
  const bar = wide ? 0.01 : 0.006
  kit.addWorld(bone, 'trim', placed(roundedFrame(w, h, bar * 1.7, bar, bar * 0.81), front.at, q))
  if (wide) kit.addWorld(bone, 'plate', placed(panel(w, h, 0.008, 0.015), mount(0, 0, 0.004).at, q))
  const tongue = panel(w * 0.66, bar, bar, bar * 0.45, 1)
  kit.addWorld(bone, 'trim', placed(tongue, front.at.clone().add(v(-w * 0.19, 0, 0.006)), q))
  const keeper = mount(wide ? 0.49 : 0.4, 0, 0.004)
  kit.addWorld(bone, 'plate', placed(panel(0.022, half * 2.4, 0.016, 0.005), keeper.at, lookQuaternion(keeper.normal)))
  for (const a of [-0.52, -0.68, -0.84]) {
    const p = mount(a, 0, 0.002)
    kit.addWorld(bone, 'dark', stud(p.at, p.normal, 0.007))
  }
}

// A stretch sleeve spans the knee joint. Leave the toes and ankle bare.
function kneeSleeves(kit: Kit, { leg: { radius: r, shin, thigh } }: Wearable) {
  for (const { tag } of SIDES) {
    const lower = 'shin' + tag
    const upper = 'thigh' + tag
    const knit = (bone: string, tone: Tone, profile: [number, number][]) =>
      kit.add(bone, tone, turned(profile.map(([x, y]) => [r * x, y]), 24))
    knit(upper, 'fabric', [[1, -thigh], [1.27, -thigh], [1.33, -thigh * 0.67], [1.18, -thigh * 0.63]])
    knit(upper, 'seam', [[1.33, -thigh * 0.73], [1.39, -thigh * 0.72], [1.39, -thigh * 0.65], [1.17, -thigh * 0.63]])
    knit(lower, 'fabric', [[1, -shin * 0.46], [1.26, -shin * 0.46], [1.38, -shin * 0.09], [1.37, 0], [1.17, r * 0.65], [0.48, r * 1.08]])
    knit(lower, 'seam', [[1.19, -shin * 0.47], [1.32, -shin * 0.46], [1.33, -shin * 0.398], [1.24, -shin * 0.39]])
    kit.add(lower, 'fabric', stud(v(0, 0, r * 1.22), v(0, 0, 1), 0.88 * r, 0.99 * r, 0.4 * r))
    for (const y of [-0.03, 0.02]) {
      kit.add(lower, 'seam', tube([-1, 0, 1].map(x => v(x * r * 0.54, (y + Math.abs(x) * 0.04) * shin, r * (1.61 - x * x * 0.09))), 0.005, 7))
    }
  }
}

function legArmour(kit: Kit, wear: Wearable): void {
  if (kit.visual.motif === 'knee-sleeve') return kneeSleeves(kit, wear)
  const { radius: r, thigh, shin, ankle, footLength } = wear.leg
  const { motif, construction: n } = kit.visual
  for (const { tag } of SIDES) {
    // A flared knee and rolled ankle surround a tapered greave. The rails and
    // the illuminated inlays follow the same profile, including on small stills.
    const bone = `shin${tag}`
    const radius = (t: number) => r * (1.48 - 0.42 * (t - 0.25))
    const sleeve = (tone: Tone, profile: [number, number][]) => {
      const rings = profile.map(([t, offset]) => new Vector2(radius(t) + offset * r, -t * shin))
      kit.add(bone, tone, new LatheGeometry(rings, 20, Math.PI))
    }
    sleeve('plate', [[0.89, -0.22], [0.86, 0.12], [0.78, 0.12], [0.72, 0], [0.26, 0], [0.21, -0.05], [0.2, -0.46]])
    sleeve('trim', [[0.27, -0.12], [0.24, 0.08], [0.2, 0.1], [0.17, 0.03], [0.17, -0.64]])
    sleeve('trim', [[0.84, 0.08], [0.83, 0.18], [0.78, 0.18], [0.77, 0.08]])
    const around = (angle: number, t: number) => v(Math.sin(angle) * radius(t), -shin * t, Math.cos(angle) * radius(t))
    for (const side of [-1, 1]) {
      const angle = side * 1.06
      const axis = v(Math.sin(angle), 0, Math.cos(angle))
      kit.add(bone, 'trim', stud(around(angle, 0.29), axis, r * 0.31, r * 0.31, r * 0.16))
      if (motif === 'rib') {
        kit.add(bone, 'trim', tube([around(angle, 0.29), around(angle * 0.89, 0.51), around(angle * 0.68, 0.76)], r * 0.1, 10))
      }
      if (motif === 'vent') {
        for (const a of [1.35, 1.68, 2.01]) {
          kit.add(bone, 'accent', tube([around(side * a, 0.38), around(side * (a + 0.14), 0.57)], r * 0.09, 6))
        }
      }
    }
    // Overlapping knee cap with a raised brow. The dark return on its
    // underside separates the joint from the luminous shin markings.
    const cap = (u: number, t: number) => {
      const x = 2 * u - 1
      const h = 0.33 - 0.11 * x * x - (0.46 - 0.22 * x * x) * t
      const p = around(x * 0.89, h)
      p.z += r * (0.11 + 0.23 * Math.sin(Math.PI * t)) * (1 - x * x)
      return p
    }
    kit.add(bone, 'plate', surfacePatch(cap, v(0, 0, 1), 12, 6))
    for (const t of [0, 1]) {
      const rim = Array.from({ length: 13 }, (_, i) => cap(i / 12, t))
      kit.add(bone, 'trim', tube(rim, r * 0.079, 13))
    }
    if (n >= 2) inset(kit, bone, { at: cap(0.5, 0.58), normal: v(0, 0, 1) }, r * 0.29, r * 0.32, false)
    const rows = n > 2 ? 3 : 2
    for (let i = 0; i < rows; i++) {
      const t = 0.4 + i * 0.125
      const chevron = [-0.69, -0.34, 0, 0.34, 0.69].map((a) => around(a, t + 0.04 - 0.14 * Math.abs(a)))
      kit.add(bone, 'accent', tube(chevron, r * 0.104, 12))
    }
    // The toe domes rise almost to the ankle. Follow their tops and turn the plate up
    // over the instep, leaving the underside flat and the ankle free to roll.
    kit.puff(`foot${tag}`, 'plate', (p, _w, nm) => 0.016 * Math.min(below(p.y, ankle * 0.24, ankle * 0.28), above(nm.y, -0.45, 0.3)))
    if (n > 2) kit.puff(`foot${tag}`, 'trim', (p, _w, nm) => 0.024 * Math.min(above(p.z, footLength * 0.42, 0.04), above(nm.y, -0.45, 0.3)))
    if (n > 0) kit.puff(`thigh${tag}`, 'plate', (p, _w, nm) => 0.018 * Math.min(within(p.y, -thigh * 0.8, -thigh * 0.22, 0.03), above(nm.z, -0.35, 0.3)))
  }
}

function clawGear(kit: Kit, wear: Wearable, tag: 'L' | 'R'): void {
  const { motif, construction: n } = kit.visual
  const { clawSize: S, claw: style, fore } = wear.arm
  const bone = `claw${tag}`
  if (motif === 'tape') return taped(kit, wear, tag)
  const soft = motif === 'mitten'
  const lift = motif === 'crusher' ? 0.034 : motif === 'slim' ? 0.016 : 0.022
  // Use the same palm, mirror and scale as the rig. Centring studs on an estimated
  // bounding box left the inner pair floating clear of the wrist on small claws.
  const mount = (s: number, angle: number) => {
    const at = wear.arm.palm.point(s, angle).multiplyScalar(S)
    const normal = wear.arm.palm.normal(s, angle)
    if (tag === 'L') {
      at.x *= -1
      normal.x *= -1
    }
    return { at: at.addScaledVector(normal, lift), normal }
  }
  // Gloves cover both fingers completely. The cuff and embroidery are soft
  // trim, and the thumb still opens on its own hinge.
  if (soft) {
    kit.cover(bone, 'cloth', lift)
    kit.cover(`thumb${tag}`, 'cloth', lift * 0.9)
    const leather = n > 0
    const winter = kit.visual.surface === 'fleece'
    const cuff = new LatheGeometry([
      new Vector2(0.14, -0.096), new Vector2(0.225, -0.096), new Vector2(0.24, -0.075),
      new Vector2(0.23, -0.048), new Vector2(0.21, 0.028), new Vector2(0.21, 0.048),
      new Vector2(0.19, 0.066), new Vector2(0.12, 0.066), new Vector2(0.1, 0),
    ], leather ? 32 : 64)
    const pos = cuff.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const rib = 1 + (leather ? 0 : 0.044 * smooth(0.068, 0.02, Math.abs(pos.getY(i) + 0.02))) * Math.cos(16 * Math.atan2(pos.getX(i), pos.getZ(i)))
      pos.setXYZ(i, pos.getX(i) * rib, pos.getY(i), pos.getZ(i) * rib)
    }
    cuff.computeVertexNormals()
    // The palm slopes out from the wrist. Tip the turnback with it and
    // flare the lower lip so the knuckles cannot poke through the knit.
    const width = 0.25 + 0.7 * style.bulk
    const angle = tag === 'L' ? 0.34 : -0.34
    const cuffAt = (g: BufferGeometry) => g.scale(S * width, S, S).rotateZ(angle)
    kit.add(bone, leather ? 'plate' : 'soft', cuffAt(cuff))
    for (const [y, r] of [[-0.084, 0.231], [0.042, 0.206]]) {
      const edge = new TorusGeometry(r, leather ? 0.009 : 0.015, 6, 32).rotateX(Math.PI / 2).translate(0, y, 0)
      kit.add(bone, leather ? 'seam' : 'soft', cuffAt(edge))
    }
    if (leather) {
      // The short strap crosses the inside of the wrist and closes with a brass snap.
      kit.add(bone, 'seam', cuffAt(turned([[0.212, -0.045], [0.234, -0.04], [0.23, 0.008], [0.21, 0.017]])))
      kit.add(bone, '#bc9157', cuffAt(new SphereGeometry(0.036, 12, 8).scale(1, 1, 0.46).translate(0, -0.015, 0.23)))
    }
    for (const face of [1, -1]) {
      // Sample between the stitches, too: a straight span sinks into the
      // longitudinal grooves on a broad claw.
      const at = (s: number, offset: number) => {
        const p = mount(s, face * (Math.PI / 2 + offset))
        return p.at.addScaledVector(p.normal, 0.006 * S)
      }
      if (leather) {
        for (const a of [-0.38, 0, 0.38]) {
          const seam = Array.from({ length: 8 }, (_, i) => at(0.19 + 0.038 * i, a * (0.77 + 0.07 * i)))
          kit.add(bone, 'seam', tube(seam, S * 0.011, 13))
        }
      } else {
        const stitch = (x: number, y: number) => at(0.35 + 0.118 * y, x * 0.49)
        const spokes = winter ? 6 : 4
        for (let i = 0; i < spokes; i++) {
          const a = 2 * Math.PI * i / spokes
          const mark = (r: number, w = 0) => stitch(Math.cos(a) * r - Math.sin(a) * w, Math.sin(a) * r + Math.cos(a) * w)
          if (winter) {
            kit.add(bone, 'soft', tube([mark(0), mark(0.45), mark(0.78), mark(1)], 0.012 * S, 8))
            kit.add(bone, 'soft', tube([mark(0.82, -0.21), mark(0.54), mark(0.82, 0.21)], 0.01 * S, 9))
          } else {
            const line = Array.from({ length: 7 }, (_, j) => mark(1 - j / 6, j / 6))
            kit.add(bone, 'soft', tube(line, 0.017 * S, 10))
          }
        }
        const centre = mount(0.35, face * Math.PI / 2)
        kit.add(bone, 'soft', stud(centre.at, centre.normal, S * 0.04))
      }
    }
    return
  }
  const cover = motif === 'slim' ? 0.62 : 0.52
  kit.puff(bone, 'plate', (p) => lift * above(p.y, -cover * S, 0.06 * S))
  if (n > 0) kit.puff(`thumb${tag}`, 'plate', (p) => lift * 0.9 * above(p.y, -0.3 * S * style.reach, 0.05 * S))
  // The cuff and its inset ring sit on the forearm, independent of wrist roll.
  const r = wear.arm.radius
  const cuff = turned([[0.9, -0.94], [1.33, -0.92], [1.39, -0.85], [1.37, -0.72], [1.21, -0.66], [0.8, -0.67]], 18)
  kit.add(`forearm${tag}`, 'trim', cuff.scale(r, fore, r))
  const ring = new TorusGeometry(1.368 * r, 0.101 * r, 6, 18).rotateX(Math.PI / 2).translate(0, -0.778 * fore, 0)
  kit.add(`forearm${tag}`, motif === 'slim' ? 'accent' : 'plate', ring)
  for (const face of [1, -1]) {
    const theta = face * Math.PI / 2
    const size = (0.073 + n * 0.003) * S
    const slim = motif === 'slim'
    inset(kit, bone, mount(0.34, theta), size * (slim ? 0.67 : 1), size * (slim ? 1.68 : motif === 'crusher' ? 1 : 1.32), false)
    // A swept return along the lower edge ties both rails together.
    const arc = Array.from({ length: 13 }, (_, i) => {
      const t = i / 6 - 1
      return mount(0.455 + 0.025 * t + (1 - t * t) * (slim ? 0.1 : 0.036), theta + face * (t * 0.365 - 0.035)).at
    })
    kit.add(bone, 'trim', tube(arc, S * 0.012, 16))
    if (motif === 'crusher') {
      for (const y of [0.25, 0.43]) {
        const bar = [-0.32, -0.16, 0, 0.16, 0.32].map((a) => mount(y, theta + a).at)
        kit.add(bone, 'trim', tube(bar, S * 0.018, 8))
      }
    }
    for (const offset of [-0.58, 0.58]) {
      const { at, normal } = mount(0.21, theta + offset)
      kit.add(bone, 'trim', stud(at, normal, 0.022 * S))
    }
    // A shorter return on the thumb side leaves room for the hinge.
    const returnRail = [0.21, 0.29, 0.36, 0.43].map((s, i) =>
      mount(s, theta - face * [0.58, 0.74, 0.68, 0.4][i]).at)
    kit.add(bone, 'trim', tube(returnRail, S * 0.018, 10))
    // Swept rails frame the inset and turn around the outside knuckle.
    const rail = [0.21, 0.29, 0.36, 0.43, 0.48].map((s, i) =>
      mount(s, theta + face * [0.58, 0.72, 0.74, 0.62, 0.33][i]).at)
    kit.add(bone, motif === 'slim' ? 'accent' : 'trim', tube(rail, S * (0.021 + n * 0.002), 13))
  }
  if (motif === 'crusher') {
    for (const s of [0.24, 0.34, 0.44]) {
      const { at, normal } = mount(s, Math.PI)
      kit.add(bone, 'trim', stud(at, normal, 0.056 * S, 0.062 * S, 0.047 * S))
    }
  }
}

/**
 * Lay overlapping strips on the two pincer lofts. A rolled edge follows
 * the same spiral as the cloth, including around the backs of the knuckles.
 */
function taped(kit: Kit, wear: Wearable, tag: 'L' | 'R'): void {
  const { clawSize: S, fore, radius, palm, finger } = wear.arm
  const mirror = tag === 'L' ? -1 : 1
  const wrap = (bone: string, host: Loft, count: number, width: number, slant: number) => {
    const cols = Math.round((host === palm ? 42 : 24) * loftDetail())
    const at = (u: number, row: number, lift: number) => {
      const a = (u * 2 - 0.5) * Math.PI
      const s = 0.094 + width * row + slant * Math.cos(a) * Math.min(row / 2, 1)
      const overSpines = host === palm ? 0.035 * smooth(0.44, 0.92, -Math.cos(a)) : 0
      const p = host.point(s, a).addScaledVector(host.normal(s, a), lift + overSpines)
      p.x *= mirror
      return p.multiplyScalar(S)
    }
    for (let i = 0; i < count; i++) {
      const strip = surfacePatch((u, t) => {
        const turn = t * 5
        const lift = [-0.012, 0.019, 0.026, 0.024, 0.02, 0.009][Math.round(turn)]
        return at(u, i + 1.12 * t, lift)
      }, v(0, 0, 1), cols, 5)
      kit.add(bone, 'tape', strip)
      const edge = surfacePatch((u, t) => at(u, i + 0.82 + t * 0.07, 0.021), v(0, 0, 1), cols, 1)
      kit.add(bone, 'seam', edge)
    }
  }
  wrap(`claw${tag}`, palm, 5, 0.082, 0.056)
  wrap(`thumb${tag}`, finger, 3, 0.088, -0.035)
  for (let i = 0; i < 3; i++) {
    const y = -0.61 - i * 0.118
    const r = radius * (1.21 + i * 0.097)
    const band = turned([[0.8, -0.085], [0.94, -0.085], [1.01, -0.066], [1, 0.038], [0.97, 0.056], [0.78, 0.056]], 22)
    kit.add(`forearm${tag}`, 'tape', band.scale(r, fore, r).translate(0, y * fore, 0))
  }
}

function helmet(kit: Kit, wear: Wearable): void {
  const { loft: host, bone, top, eyeY, eyeRadius } = wear.head
  const { construction: n } = kit.visual
  const lift = 0.028
  // The brim clears the eyes in front and comes down over the sides and back.
  const brow = Math.min(eyeY + eyeRadius * 1.2, top - 0.07)
  const brim = (phi: number) => brow - eyeRadius * 2.4 * smooth(0.95, 1.7, Math.abs(phi))
  kit.puff(bone, 'plate', (_p, w) => lift * above(w.y, brim(fromFront(host, w)), 0.03))
  // Brows ride on top of the helmet instead of being buried under it.
  for (const tag of ['L', 'R']) {
    const node = kit.rig.bones.get(`brow${tag}`)
    const rest = kit.rig.rest.get(`brow${tag}`)
    if (!node || !rest) continue
    node.translateZ(lift)
    rest.position.copy(node.position)
  }
  const rim: Vector3[] = []
  for (let i = -28; i < 28; i++) {
    const phi = (i / 28) * Math.PI
    // The angular parameter of a flattened or boxy head differs from the bearing
    // used to cut the plate. Sample that bearing to seat the rim on the actual lip.
    const angle = fromFront(host, onBody(host, brim(phi), phi).at)
    rim.push(onBody(host, brim(angle) + 0.018, phi, lift * 0.92).at)
  }
  kit.addWorld(bone, 'trim', piping(rim, 0.013))
  // Crest over the crown, front to back.
  const crest: Vector3[] = []
  for (let i = 0; i <= 6; i++) crest.push(onBody(host, brow + 0.03 + ((top - 0.004 - brow - 0.03) * i) / 6, 0, lift).at)
  const nape = brim(Math.PI) + 0.022
  for (let i = 1; i <= 12; i++) {
    const t = i / 12
    crest.push(onBody(host, top - (top - nape) * t * t, Math.PI, lift).at)
  }
  kit.addWorld(bone, 'trim', tube(crest, 0.017 + n * 0.003, 48))
  if (n >= 2) {
    // Two chasing lines meet the spine of the helm above the nape.
    for (const { s } of SIDES) {
      kit.addWorld(bone, 'trim', seam(host, [brow, s * 2.18], [nape + 0.055, s * Math.PI], lift, 0.009, 10))
    }
  }
  const gem = onBody(host, brow + 0.035, 0, lift + 0.012)
  inset(kit, bone, gem, 0.035 + n * 0.004, 0.039 + n * 0.005)
  for (const { s } of SIDES) {
    // Chased temple guard with an inset pin. Follow the changing brow
    // height instead of stretching the same band across every head.
    const guard = Array.from({ length: 21 }, (_, i) => {
      const a = 1.04 + i * 0.092
      const phi = s * a
      const angle = fromFront(host, onBody(host, brim(phi), phi).at)
      return onBody(host, brim(angle) + 0.055 + 0.022 * Math.sin(i * Math.PI / 20), phi, lift + 0.003).at
    })
    kit.addWorld(bone, 'trim', tube(guard, 0.007, 29))
    for (const a of [1.56, 2.26, 2.79]) {
      const pin = onBody(host, brim(a) + 0.036, s * a, lift + 0.002)
      kit.addWorld(bone, 'trim', stud(pin.at, pin.normal, 0.011))
    }
    const bolt = onBody(host, brim(1.9) + 0.05, s * 1.9, lift)
    kit.addWorld(bone, 'trim', stud(bolt.at, bolt.normal, 0.018))
    if (n >= 2) {
      const fin = onBody(host, brow + 0.01, s * 1.25, lift * 0.5)
      kit.addWorld(bone, 'trim', placed(spike(0.07 + n * 0.022, 0.034), fin.at, alongY(fin.normal.clone().add(v(0, 0.9, -0.2)))))
      kit.addWorld(bone, 'accent', seam(host, [brow + 0.01, s * 0.5], [brow - 0.02, s * 1.05], lift + 0.001, 0.006, 5))
    }
  }
  if (n === 4) {
    const peak = onBody(host, top - 0.03, 0, lift * 0.5)
    kit.addWorld(bone, 'trim', placed(spike(0.17, 0.04), peak.at, alongY(v(0, 1, 0.25))))
  }
}

/** How a shape is built. Claw shapes are built once per claw, with its side. */
type ShapeBuilder = (kit: Kit, wear: Wearable, side: 'L' | 'R') => void

/**
 * One builder per shape. A new shape goes here (and in SHAPE_SLOT in src/lib/gear/catalog.ts);
 * hats are the exception, built by `equipHat` from their own socket.
 */
const SHAPE_BUILDERS: Record<Exclude<GearShape, 'hat' | 'face-accessory'>, ShapeBuilder> = {
  'shell-plate': (kit, wear) => torsoArmour(kit, wear),
  'belt-plate': (kit, wear) => belt(kit, wear),
  'leg-plate': (kit, wear) => legArmour(kit, wear),
  gauntlet: (kit, wear, side) => clawGear(kit, wear, side),
  hammer: heldProp,
  helmet: (kit, wear) => helmet(kit, wear),
  'antenna-fittings': (kit, wear) => antennaGear(kit, wear),
  garment: (kit, wear) => garment(kit, wear),
  shoes: (kit, wear) => shoes(kit, wear),
  'held-prop': heldProp,
}

/** Every catalog item this renderer can build. */
export function supportsEquipment(key: string): boolean {
  return Boolean(getEquipmentVisual(key))
}

export type MountedGear = GearItem & { slot: string }

/**
 * Slots in build order: body first so later pieces sit on the bare surface, and `head` before
 * `face` so ear/face headsets know when a hat occupies the crown.
 */
const BUILD_ORDER = ['carapace', 'belt', 'legs', 'claws-1', 'claws-2', 'antennae', 'head', 'face'] as const

/**
 * Build and mount everything a character has equipped. Call after the rig is finalized and the
 * rest positions are baked. A hat set through the legacy `accessory` field is used when the
 * head slot is empty (or face slot is empty for legacy visor/headset).
 */
export function equipAll(rig: Rig, equipment: EquippedAppearance | undefined, accessory: Parameters<typeof equipAccessory>[1]): MountedGear[] {
  const wear = rig.wear
  const items: MountedGear[] = []
  let headDone = false
  const mountHeadWear = (key: string, visual: ReturnType<typeof getEquipmentVisual>) => {
    const piece = visual?.hat ?? visual?.faceGear
    if (!visual || !piece) return
    // The original base hats keep their own colours; rarer versions are tinted like the rest of
    // their tier, and collection hats wear their collection's palette.
    const { baseKey, rarity } = parseVariantKey(key)
    const designed = GEAR_PIECE_BY_KEY.get(baseKey)?.ladder === false
    const mounted = equipHat(rig, piece, designed || (rarity && rarity !== 'common') ? visual : undefined)
    if (mounted) items.push({ ...mounted, slot: visual.category })
  }
  const applyLegacyAccessory = () => {
    if (headDone || accessory === 'none') return
    headDone = true
    if ((accessory === 'visor' || accessory === 'headset') && equipment?.face?.visualKey) return
    const hat = equipAccessory(rig, accessory)
    if (hat) {
      items.push({ ...hat, slot: accessory === 'visor' || accessory === 'headset' ? 'face' : 'head' })
      const headSocket = rig.sockets.get('head')
      if (headSocket?.node.children.length) headSocket.node.userData.occupied = true
    }
  }
  for (const slot of BUILD_ORDER) {
    if (slot === 'face') applyLegacyAccessory()
    const key = equipment?.[slot]?.visualKey
    const visual = key ? getEquipmentVisual(key) : undefined
    if (!visual) continue
    if (slot === 'head') {
      headDone = true
      const headSocket = rig.sockets.get('head')
      if (headSocket) headSocket.node.userData.occupied = true
    }
    if (visual.shape === 'hat' || visual.shape === 'face-accessory') {
      mountHeadWear(key ?? '', visual)
      continue
    }
    if (!wear) continue
    const kit = new Kit(rig, visual)
    SHAPE_BUILDERS[visual.shape](kit, wear, slot === 'claws-2' ? 'R' : 'L')
    items.push({ ...kit.finish(), slot })
  }
  applyLegacyAccessory()
  return items
}
