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
import { BoxGeometry, BufferGeometry, CatmullRomCurve3, ConeGeometry, CylinderGeometry, LatheGeometry, Quaternion, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three'
import { getEquipmentVisual } from '../avatar/equipment'
import type { EquippedAppearance } from '../character-appearance'
import { parseVariantKey } from '../gear-variants'
import { GEAR_PIECE_BY_KEY } from '../gear/catalog'
import type { GearShape } from '../gear/types'
import { equipAccessory, equipHat, type GearItem } from './gear'
import { Kit, SIDES, above, below, bevel, fromFront, onBody, seam, smooth, stud, tube, v, within, type Tone } from './gear-kit'
import { cape, garment, scarf, shoes, stole } from './gear-cloth'
import { heldProp } from './gear-props'
import { alongY, placed, spike } from './parts'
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

/** Closed piping has no tapered ends or break at the back of the character. */
function piping(points: Vector3[], radius: number) {
  return new TubeGeometry(new CatmullRomCurve3(points, true), points.length * 2, radius, 8, true)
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
        kit.addWorld(bone, 'accent', seam(host, [start, phi], [mid - 0.03, phi + s * 0.05], lift + 0.001, 0.008, 3))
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

function belt(kit: Kit, wear: Wearable): void {
  const { loft: host, bone, belt: y } = wear.torso
  const { motif, construction: n } = kit.visual
  if (motif === 'cord') return cordSash(kit, wear)
  if (motif === 'dress') return dressBelt(kit, wear)
  if (motif === 'buckle') return dressBelt(kit, wear, true)
  if (motif === 'lanyard') return lanyard(kit, wear)
  if (motif === 'scarf') return scarf(kit, wear)
  if (motif === 'cape') return cape(kit, wear)
  if (motif === 'stole') return stole(kit, wear)
  const half = 0.036 + n * 0.003
  const lift = 0.046
  kit.puff(bone, 'plate', (_p, w) => lift * within(w.y, y - half, y + half, 0.014))
  for (const edge of [half - 0.006, -half + 0.006]) {
    const pts: Vector3[] = []
    for (let i = 0; i < 40; i++) pts.push(onBody(host, y + edge, Math.PI - (i / 40) * Math.PI * 2, lift * 0.82).at)
    kit.addWorld(bone, 'trim', piping(pts, 0.008))
  }
  const front = onBody(host, y, 0, lift)
  const size = 0.05 + n * 0.005
  inset(kit, bone, front, size, size * 0.95)
  for (const { s } of SIDES) {
    const bolt = onBody(host, y, s * 0.85, lift)
    kit.addWorld(bone, 'trim', stud(bolt.at, bolt.normal, 0.013))
    if (motif === 'vent') {
      for (const phi of [0.46, 0.6]) kit.addWorld(bone, 'accent', seam(host, [y + half * 0.5, s * phi], [y - half * 0.5, s * phi], lift + 0.001, 0.006, 2))
    }
    if (n >= 2) {
      const side = onBody(host, y - (n === 4 ? 0.012 : 0), s * 1.3, lift)
      kit.addWorld(bone, 'plate', stud(side.at, side.normal, n === 4 ? 0.05 : 0.038, n === 4 ? 0.062 : 0.048, 0.022))
      kit.addWorld(bone, 'accent', stud(side.at.clone().addScaledVector(side.normal, 0.017), side.normal, 0.008, 0.026, 0.008))
    }
    if (n === 3) kit.addWorld(bone, 'accent', seam(host, [y + half * 0.6, s * 0.36], [y - half * 0.3, s * 0.14], lift + 0.001, 0.006, 3))
  }
}

/** Belts sit over whatever garment is worn, so their parts ride out past the cloth. */
const OVER_CLOTH = 0.05

/** Two cords twisted round the waist, knotted at the left hip, the ends left hanging with tassels. */
function cordSash(kit: Kit, wear: Wearable): void {
  const { loft: host, bone, belt: y } = wear.torso
  for (const k of [0, Math.PI]) {
    const pts: Vector3[] = []
    for (let i = 0; i <= 160; i++) {
      const phi = Math.PI - (i / 160) * Math.PI * 2
      const twist = phi * 9 + k
      pts.push(onBody(host, y + 0.011 * Math.sin(twist), phi, OVER_CLOTH - 0.012 + 0.007 * Math.cos(twist)).at)
    }
    kit.addWorld(bone, 'fabric', tube(pts, 0.011, 320))
  }
  const knot = onBody(host, y, 0.75, OVER_CLOTH + 0.006)
  kit.addWorld(bone, 'fabric', stud(knot.at, knot.normal, 0.03, 0.028, 0.026))
  for (const [dphi, len] of [[-0.05, 0.2], [0.07, 0.16]]) {
    const pts = [0, 0.5, 1].map((t) => onBody(host, y - 0.02 - len * t, 0.75 + dphi * (1 + t), OVER_CLOTH + 0.01 + t * 0.015).at)
    kit.addWorld(bone, 'fabric', tube(pts, 0.009, 16))
    const end = pts[2]
    const tassel = new CylinderGeometry(0.012, 0.022, 0.05, 10)
    kit.addWorld(bone, 'soft', placed(tassel, end.clone().add(v(0, -0.025, 0))))
  }
}

/**
 * A slim leather dress belt with a plain rectangular frame buckle in front. `wide`: a broad
 * pilgrim belt with a big square buckle.
 */
function dressBelt(kit: Kit, wear: Wearable, wide = false): void {
  const { loft: host, bone, belt: y } = wear.torso
  const half = wide ? 0.045 : 0.024
  kit.puff(bone, 'plate', (_p, w) => OVER_CLOTH * within(w.y, y - half, y + half, 0.01))
  for (const edge of [half - 0.005, -half + 0.005]) {
    const pts: Vector3[] = []
    for (let i = 0; i < 40; i++) pts.push(onBody(host, y + edge, Math.PI - (i / 40) * Math.PI * 2, OVER_CLOTH * 0.9).at)
    kit.addWorld(bone, 'seam', piping(pts, 0.003))
  }
  const front = onBody(host, y, 0, OVER_CLOTH + 0.006)
  const q = lookQuaternion(front.normal)
  const w = wide ? 0.13 : 0.085
  const h = wide ? 0.12 : 0.07
  const bar = wide ? 0.02 : 0.011
  for (const [bw, bh, x, by] of [[w, bar, 0, h / 2], [w, bar, 0, -h / 2], [bar, h, w / 2, 0], [bar, h, -w / 2, 0]]) {
    kit.addWorld(bone, 'trim', placed(new BoxGeometry(bw + bar, bh + (bw === bar ? bar : 0), 0.012), front.at.clone().add(v(x, by, 0).applyQuaternion(q)), q))
  }
  // The prong across the middle, and the strap end through a keeper loop to the left.
  if (wide) {
    // The strap shows through the frame, and the prong runs up the middle.
    kit.addWorld(bone, 'plate', placed(new BoxGeometry(w, h, 0.008), front.at.clone().add(v(0, 0, -0.004).applyQuaternion(q)), q))
    kit.addWorld(bone, 'trim', placed(new BoxGeometry(0.01, h * 0.9, 0.01), front.at.clone().add(v(0, 0, 0.004).applyQuaternion(q)), q))
  } else kit.addWorld(bone, 'trim', placed(new BoxGeometry(w * 0.7, 0.007, 0.01), front.at.clone().add(v(0, 0, 0.004).applyQuaternion(q)), q))
  const keeper = onBody(host, y, 0.32, OVER_CLOTH + 0.004)
  const kq = lookQuaternion(keeper.normal)
  kit.addWorld(bone, 'plate', placed(new BoxGeometry(0.018, half * 2.4, 0.01), keeper.at, kq))
}

/**
 * A lanyard: a strap round the back of the neck, down both sides of the chest to a badge on a clip.
 * On a crab it hangs from under the face, over the shell.
 */
function lanyard(kit: Kit, wear: Wearable): void {
  const crab = wear.race === 'crab'
  const host = crab ? wear.head.loft : wear.torso.loft
  const bone = crab ? wear.head.bone : wear.torso.bone
  const neckFront = crab ? wear.head.eyeY - wear.head.eyeRadius * 2.25 : wear.torso.top - 0.03
  const neck = (phi: number) => (crab ? neckFront + 0.2 * smooth(0.5, 2.3, phi) : neckFront)
  const badgeY = neckFront - (crab ? 0.15 : Math.min(0.3, (wear.torso.top - wear.torso.belt) * 0.45))
  const lift = OVER_CLOTH
  const pts: Vector3[] = []
  // Down the right side to the clip, round the back of the neck, and down the left side.
  for (let i = 0; i <= 6; i++) pts.push(onBody(host, badgeY + 0.05 + (neck(0.55) - badgeY - 0.05) * (i / 6), -0.08 - 0.47 * Math.pow(i / 6, 1.4), lift).at)
  for (let i = 1; i < 24; i++) {
    const phi = -0.55 - (i / 24) * (Math.PI * 2 - 1.1)
    const a = phi < -Math.PI ? phi + Math.PI * 2 : phi
    pts.push(onBody(host, neck(Math.abs(a)), a, lift).at)
  }
  for (let i = 6; i >= 0; i--) pts.push(onBody(host, badgeY + 0.05 + (neck(0.55) - badgeY - 0.05) * (i / 6), 0.08 + 0.47 * Math.pow(i / 6, 1.4), lift).at)
  kit.addWorld(bone, 'fabric', tube(pts, 0.01, 160))
  const clip = onBody(host, badgeY + 0.045, 0, lift + 0.006)
  kit.addWorld(bone, 'trim', stud(clip.at, clip.normal, 0.016, 0.022, 0.01))
  const badge = onBody(host, badgeY - 0.04, 0, lift + 0.01)
  const q = lookQuaternion(badge.normal)
  kit.addWorld(bone, 'soft', placed(new BoxGeometry(0.11, 0.14, 0.008), badge.at, q))
  kit.addWorld(bone, 'paint', placed(new BoxGeometry(0.11, 0.035, 0.01), badge.at.clone().add(v(0, 0.052, 0).applyQuaternion(q)), q))
  for (const [x, lw] of [[0, 0.07], [-0.012, 0.05]] as const) {
    const at = badge.at.clone().add(v(x, x ? -0.04 : -0.015, 0.005).applyQuaternion(q))
    kit.addWorld(bone, 'dark', placed(new BoxGeometry(lw, 0.008, 0.004), at, q))
  }
}

function legArmour(kit: Kit, wear: Wearable): void {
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
  if (motif === 'hammer') return hammer(kit, wear, tag)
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
    const cuff = new LatheGeometry([
      new Vector2(0.14, -0.096), new Vector2(0.225, -0.096), new Vector2(0.24, -0.075),
      new Vector2(0.23, -0.048), new Vector2(0.21, 0.028), new Vector2(0.21, 0.048),
      new Vector2(0.19, 0.066), new Vector2(0.12, 0.066), new Vector2(0.1, 0),
    ], 48)
    const pos = cuff.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const rib = 1 + 0.045 * Math.cos(16 * Math.atan2(pos.getX(i), pos.getZ(i)))
      pos.setXYZ(i, pos.getX(i) * rib, pos.getY(i), pos.getZ(i) * rib)
    }
    cuff.computeVertexNormals()
    // The palm slopes out from the wrist. Tip the turnback with it and
    // flare the lower lip so the knuckles cannot poke through the knit.
    const width = 0.25 + 0.7 * style.bulk
    kit.add(bone, 'soft', cuff.scale(S * width, S, S).rotateZ(tag === 'L' ? 0.34 : -0.34))
    for (const face of [1, -1]) {
      const at = (s: number, offset: number) => mount(s, face * (Math.PI / 2 + offset)).at
      // Three raised darts on a leather glove. Mittens get a woven diamond.
      if (n > 0) {
        for (const a of [-0.34, 0, 0.34]) {
          kit.add(bone, 'soft', tube([at(0.23, a), at(0.33, a), at(0.46, a * 1.2)], S * 0.012, 9))
        }
      } else {
        const diamond = [at(0.25, 0), at(0.35, 0.38), at(0.45, 0), at(0.35, -0.38)]
        kit.add(bone, 'soft', new TubeGeometry(new CatmullRomCurve3(diamond, true, 'catmullrom', 0.14), 16, S * 0.017, 6, true))
        const centre = mount(0.35, face * Math.PI / 2)
        kit.add(bone, 'soft', stud(centre.at, centre.normal, S * 0.035))
      }
    }
    return
  }
  const cover = motif === 'slim' ? 0.62 : 0.52
  kit.puff(bone, 'plate', (p) => lift * above(p.y, -cover * S, 0.06 * S))
  if (n > 0) kit.puff(`thumb${tag}`, 'plate', (p) => lift * 0.9 * above(p.y, -0.3 * S * style.reach, 0.05 * S))
  // Cuff where the gauntlet meets the forearm.
  kit.puff(`forearm${tag}`, 'trim', (p) => 0.02 * below(p.y, -fore * 0.76, 0.02))
  for (const face of [1, -1]) {
    const theta = face * Math.PI / 2
    const size = (0.073 + n * 0.003) * S
    inset(kit, bone, mount(0.34, theta), size, size * 1.32, false)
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
 * Athletic tape: a smooth wrap over the palm and the base of the thumb, wound on a slant, with a
 * fine line at the edge of every strip, and two bands round the wrist. The pincer tips stay bare.
 */
function taped(kit: Kit, wear: Wearable, tag: 'L' | 'R'): void {
  const { clawSize: S, claw: style, fore } = wear.arm
  const lift = 0.014
  // Strips run on a slant: u = y + x * slant is constant along each edge.
  const slant = 0.3
  const plane = v(slant, 1, 0)
  const scale = plane.length()
  plane.normalize()
  const wrap = (bone: string, from: number, to: number, strip: number, soft: number) => {
    kit.puff(bone, 'tape', (p) => lift * within(p.dot(plane) * scale, to, from, soft))
    for (let u = from - strip; u > to + strip * 0.4; u -= strip) {
      const line = kit.slice(bone, plane, u / scale, lift + 0.001)
      if (line.length) kit.add(bone, 'seam', tube(line, 0.0035, 80))
    }
  }
  wrap(`claw${tag}`, 0.05 * S, -0.4 * S * style.reach, 0.07 * S, 0.03 * S)
  wrap(`thumb${tag}`, 0.0, -0.2 * S * style.reach, 0.06 * S, 0.025 * S)
  wrap(`forearm${tag}`, -fore * 0.6, -fore * 0.92, fore * 0.11, 0.02)
}

/** Held upright in the pinch: the shaft runs up the front of the claw and the head sits above it. */
function hammer(kit: Kit, wear: Wearable, tag: 'L' | 'R'): void {
  const socket = kit.rig.sockets.get(`claw${tag}`)
  if (!socket) return
  const { construction: n } = kit.visual
  const bone = `claw${tag}`
  const { clawSize: S, claw: style } = wear.arm
  const lean = tag === 'L' ? -0.16 : 0.16
  const q = alongY(v(lean, 1, 0.1))
  // Clear of the palm's front face.
  const grip = socket.node.position.clone().add(v(0, 0, 0.24 * style.bulk * S * style.depth + 0.035))
  const part = (geo: BufferGeometry, along: number) => placed(geo, grip.clone().add(v(0, along, 0).applyQuaternion(q)), q)
  const below = 0.16 * S
  const length = 0.74 * S + below
  kit.add(bone, 'dark', part(new CylinderGeometry(0.02, 0.023, length, 14), length / 2 - below))
  kit.add(bone, 'trim', part(new CylinderGeometry(0.029, 0.029, 0.045, 14), -below))
  for (const at of [0.0, 0.05, 0.1]) kit.add(bone, 'plate', part(new TorusGeometry(0.024, 0.006, 6, 14).rotateX(Math.PI / 2), at))
  const w = 0.22 + n * 0.014
  const h = 0.12 + n * 0.008
  const top = length - below
  kit.add(bone, 'plate', part(new BoxGeometry(w, h, h * 0.95), top))
  for (const side of [1, -1]) {
    kit.add(bone, 'trim', part(new BoxGeometry(0.03, h * 1.12, h * 1.07).translate(side * (w / 2 - 0.005), 0, 0), top))
    kit.add(bone, 'accent', part(new BoxGeometry(w * 0.3, 0.012, 0.012).translate(side * w * 0.22, 0, h * 0.48), top))
  }
  kit.add(bone, 'trim', part(new BoxGeometry(0.07, h * 1.1, h * 1.04), top))
  if (n >= 2) kit.add(bone, 'trim', part(new ConeGeometry(0.03, 0.07, 10).translate(0, h / 2 + 0.03, 0), top))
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

/** Feeler gear rides the character's own antennae, whatever style they picked. */
function antennaGear(kit: Kit, wear: Wearable): void {
  const { motif, construction: n } = kit.visual
  const t = wear.antenna.thick
  for (const { s, tag } of SIDES) {
    const base = `antenna${tag}`
    // Each piece rides the link of the bending antenna it sits on.
    const at = (u: number) => kit.rig.chainBoneAt(base, u)
    const curve = new CatmullRomCurve3(wear.antenna.path.map((p) => v(p.x * s, p.y, p.z)), false, 'centripetal')
    const ring = (u: number, radius: number, thick: number, tone: Tone) => {
      const g = new TorusGeometry(radius, thick, 8, 20)
      g.rotateX(Math.PI / 2)
      kit.addWorld(at(u), tone, placed(g, curve.getPointAt(u), alongY(curve.getTangentAt(u))))
    }
    if (motif === 'panels') {
      panels(kit, curve, at, t, s)
      continue
    }
    const sleeve = new LatheGeometry([
      new Vector2(1.8, -1.2), new Vector2(1.8, -0.65), new Vector2(1.36, 0.08),
      new Vector2(1.35, 0.8), new Vector2(1.52, 1), new Vector2(1.45, 1.2), new Vector2(0.8, 1.2),
    ], 16).scale(t, t, t)
    kit.addWorld(at(0.05), 'plate', placed(sleeve, curve.getPointAt(0.05), alongY(curve.getTangentAt(0.05))))
    ring(0.1, t * 1.6, t * 0.4, 'trim')
    const bands = n >= 3 ? [0.32, 0.5, 0.68] : n >= 1 ? [0.36, 0.6] : [0.45]
    for (const u of bands) ring(u, t * (1.25 - u * 0.6), t * 0.3, 'trim')
    const end = curve.getPointAt(1)
    const dir = curve.getTangentAt(1)
    const radius = t * (0.85 + n * 0.14)
    // Seat the lens in a flared ferrule. Both ride the last flexible link.
    const cup = new LatheGeometry([
      new Vector2(0.42, -1.4), new Vector2(0.7, -1.4), new Vector2(0.75, -1),
      new Vector2(1.08, -0.58), new Vector2(1.08, -0.32), new Vector2(0.9, -0.22),
    ], 14).scale(radius, radius, radius)
    kit.addWorld(at(1), 'trim', placed(cup, end, alongY(dir)))
    kit.addWorld(at(1), 'accent', placed(new SphereGeometry(radius, 14, 10), end))
    if (motif === 'crown') {
      for (let i = 0; i < 3; i++) {
        const prong = new ConeGeometry(t * 0.34, t * 2.6, 8)
        prong.translate(0, t * 1.5, 0)
        const lean = new Quaternion().setFromAxisAngle(dir, (i / 3) * Math.PI * 2).multiply(alongY(dir.clone().add(v(0.55, 0.2, 0.3).cross(dir).multiplyScalar(0.9))))
        kit.addWorld(at(1), 'trim', placed(prong, end, lean))
      }
    } else if (n >= 2) {
      // A small dish part way up, facing outward.
      const u = 0.5
      const dish = new ConeGeometry(t * 2.1, t * 1.1, 16, 1, true)
      dish.translate(0, t * 0.55, 0)
      const out = v(s, 0.25, 0.35)
      kit.addWorld(at(u), 'trim', placed(dish, curve.getPointAt(u).addScaledVector(out.normalize(), t * 0.9), alongY(out.clone().negate())))
      kit.addWorld(at(u), 'accent', placed(new SphereGeometry(t * 0.45, 10, 8), curve.getPointAt(u).addScaledVector(out, t * 1.7)))
    }
  }
}

/**
 * Small glass panels floating round an antenna, each square to the stalk and turned a little
 * further round it than the last, with a fine ring marking its orbit. More panels with construction.
 */
function panels(kit: Kit, curve: CatmullRomCurve3, at: (u: number) => string, t: number, s: number): void {
  const n = kit.visual.construction
  const stops = n >= 3 ? [0.34, 0.6, 0.86] : n >= 1 ? [0.45, 0.8] : [0.6]
  const sleeve = new CylinderGeometry(t * 1.4, t * 1.6, t * 2, 16)
  kit.addWorld(at(0.05), 'trim', placed(sleeve, curve.getPointAt(0.05), alongY(curve.getTangentAt(0.05))))
  stops.forEach((u, i) => {
    const p = curve.getPointAt(u)
    const dir = curve.getTangentAt(u)
    const along = alongY(dir)
    const radius = t * (3.6 - u)
    if (i === 1 || stops.length === 1) {
      const ring = new TorusGeometry(radius, t * 0.1, 6, 40)
      ring.rotateX(Math.PI / 2)
      kit.addWorld(at(u), 'accent', placed(ring, p, along))
    }
    // Round the stalk: outward to the side for the first, then further round for each one after.
    const angle = s * (0.9 + i * 2.1)
    const off = v(Math.cos(angle) * radius, 0, Math.sin(angle) * radius)
    const centre = p.clone().add(off.clone().applyQuaternion(along))
    const face = new Quaternion().setFromAxisAngle(v(0, 1, 0), Math.PI / 2 - angle)
    const q = along.clone().multiply(face)
    const w = t * (4.4 - u * 1.2)
    const h = w * 0.68
    kit.addWorld(at(u), 'glass', placed(new BoxGeometry(w, h, t * 0.25), centre, q))
    const frame = (bw: number, bh: number, x: number, y: number) => kit.addWorld(at(u), 'trim', placed(new BoxGeometry(bw, bh, t * 0.35), centre.clone().add(v(x, y, 0).applyQuaternion(q)), q))
    frame(w, t * 0.22, 0, h / 2)
    frame(w, t * 0.22, 0, -h / 2)
    frame(t * 0.22, h, w / 2, 0)
    frame(t * 0.22, h, -w / 2, 0)
    // A line of "text" across the glass.
    kit.addWorld(at(u), 'accent', placed(new BoxGeometry(w * 0.55, t * 0.12, t * 0.3), centre.clone().add(v(-w * 0.1, h * 0.12, 0).applyQuaternion(q)), q))
  })
  const end = curve.getPointAt(1)
  kit.addWorld(at(1), 'accent', placed(new SphereGeometry(t * (0.85 + n * 0.14), 16, 12), end))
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
  hammer: (kit, wear, side) => hammer(kit, wear, side),
  helmet: (kit, wear) => helmet(kit, wear),
  'antenna-fittings': (kit, wear) => antennaGear(kit, wear),
  garment: (kit, wear) => garment(kit, wear),
  shoes: (kit, wear) => shoes(kit, wear),
  'held-prop': (kit, wear, side) => heldProp(kit, wear, side),
}

/** Every catalog item this renderer can build. */
export function supportsEquipment(key: string): boolean {
  return Boolean(getEquipmentVisual(key))
}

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
export function equipAll(rig: Rig, equipment: EquippedAppearance | undefined, accessory: Parameters<typeof equipAccessory>[1]): GearItem[] {
  const wear = rig.wear
  const items: GearItem[] = []
  let headDone = false
  const mountHeadWear = (key: string, visual: ReturnType<typeof getEquipmentVisual>) => {
    const piece = visual?.hat ?? visual?.faceGear
    if (!visual || !piece) return
    // The original base hats keep their own colours; rarer versions are tinted like the rest of
    // their tier, and collection hats wear their collection's palette.
    const { baseKey, rarity } = parseVariantKey(key)
    const designed = GEAR_PIECE_BY_KEY.get(baseKey)?.ladder === false
    const mounted = equipHat(rig, piece, designed || (rarity && rarity !== 'common') ? visual : undefined)
    if (mounted) items.push(mounted)
  }
  const applyLegacyAccessory = () => {
    if (headDone || accessory === 'none') return
    headDone = true
    if ((accessory === 'visor' || accessory === 'headset') && equipment?.face?.visualKey) return
    const hat = equipAccessory(rig, accessory)
    if (hat) {
      items.push(hat)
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
    items.push(kit.finish())
  }
  applyLegacyAccessory()
  return items
}
