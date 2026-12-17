/**
 * Garments use the body's actual measurements. Close-fitting fabric follows
 * the shell, tailored jackets span the plates on a smooth form, and longer
 * pieces bend from the hip over the walking legs.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Vector3 } from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Loft } from './loft'
import { Kit, SIDES, onBody, piping, smooth, stud, tube, v } from './gear-kit'
import type { Wearable } from './rig'
import { placed } from './parts'
import { SWIMMERETS } from './species'
import { tailoredJacket } from './tailoring'
import { bodice } from './gear-bodice'
import { sleeves } from './gear-fabric'
import { panel, roundedFrame } from './gear-detail'

/** How far a crab's neckline stays below its mouth line. */
const MOUTH_CLEAR = 0.115

export function garment(kit: Kit, wear: Wearable): void {
  const { bottom, belt } = wear.torso
  const { motif, construction: n } = kit.visual
  const tailored = motif === 'coat' || motif === 'jacket' || motif === 'blazer'
  // A lobster's swimmerets and both species' short walking legs would poke through the cloth.
  for (const { tag } of SIDES) {
    for (let i = 0; i < SWIMMERETS.length; i++) kit.tuck(`swimmeret${i}${tag}`)
    for (const leg of [1, 2]) kit.tuck(`sideLeg${leg}a${tag}`)
  }

  if (motif !== 'tank' && motif !== 'snowman') sleeves(kit, wear)
  // The body, all the way round, from just under the belt line up to the neck.
  const hip = Math.min(bottom, belt) - (wear.race === 'crab' ? 0.08 : 0.04)
  // A coat needs to start flaring above a crab's wide upper legs.
  const hem = motif === 'coat' && wear.race === 'crab' ? belt - 0.025 : hip
  const neck = collarLine(wear, motif)
  if (tailored) {
    const waist = tailoredJacket(kit, wear, neck.y, hem)
    if (motif === 'coat') {
      const drop = wear.leg.thigh + wear.leg.shin * (n >= 4 ? 0.55 : n === 3 ? 0.3 : -0.25)
      skirt(kit, wear, hem, drop + (hem - hip), 'trim', 0.008, waist)
    }
    return
  }

  const waist = bodice(kit, wear, neck.y, hem)
  const { thigh, shin } = wear.leg
  if (motif === 'robe') skirt(kit, wear, hem, thigh + shin, 'trim', 0.011, waist)
  if (motif === 'wrap') skirt(kit, wear, hem, thigh * 0.57, 'seam', 0.007, waist)
  if (motif === 'santa') skirt(kit, wear, hem, thigh * 0.61, 'soft', 0.031, waist)
  if (motif === 'elf' || motif === 'pilgrim') skirt(kit, wear, hem, thigh * 0.51, 'soft', 0.007, waist)
}

/** Where a garment's neckline runs: round the top of the torso, or on a crab round the lower shell under the face. */
interface Neckline {
  host: Loft
  bone: string
  /** Height of the neckline at an angle from the front. */
  y: (phi: number) => number
}

function collarLine(wear: Wearable, motif: string): Neckline {
  const crab = wear.race === 'crab'
  const host = crab ? wear.head.loft : wear.torso.loft
  const bone = crab ? wear.head.bone : wear.torso.bone
  let y: (phi: number) => number
  if (crab) {
    const { eyeY, eyeRadius, mouthY } = wear.head
    // Under the face, and always well clear of the mouth: a round or small head puts the mouth
    // lower, and cloth lifted off the underside of the dome reads higher than it sits.
    const front = Math.min(eyeY - eyeRadius * 2.25, mouthY - MOUTH_CLEAR)
    const back = front + (motif === 'tank' ? 0.1 : 0.2)
    y = (phi) => front + (back - front) * smooth(0.5, 2.3, phi)
  } else {
    y = () => wear.torso.top - 0.015
  }
  return { host, bone, y }
}

/**
 * The coat below the torso: a ring round the hem, carried down and out so it hangs round the
 * outside of the walking legs, wherever the species and build put them, with a little room to
 * spare. It rides the torso bone, open a little at the front so the legs show as it walks.
 */
function skirt(kit: Kit, wear: Wearable, hem: number, drop: number, edges: 'trim' | 'seam' | 'soft', edgeR: number, waist: (phi: number) => Vector3): void {
  const { bone } = wear.torso
  // On a crab the coat hangs from the underside of the shell, which it already covers, so it
  // drops cleanly round the wide stance instead of starting from the narrow body below.
  const crab = wear.race === 'crab'
  const host = crab ? wear.head.loft : wear.torso.loft
  const top = hem
  const length = Math.min(drop, top - kit.rig.restWorldOf('footL').position.y - wear.leg.ankle * 1.12 - 0.025)
  // A short tunic falls almost straight. A full-length coat needs more
  // room to swing, without forcing the same flare into a short hem.
  const flare = smooth(0.12, 0.52, length)
  const cols = 64
  const rows = Math.round(10 + 14 * flare)
  // The fronts meet at the waist; the legs show only when they move apart.
  const split = 0.018
  const k = host.key(host.sAt(top))
  const cx = k.x ?? 0
  const cz = (waist(0).z + waist(Math.PI).z) / 2
  const verts: number[] = []
  const index: number[] = []
  const ring = Array.from({ length: cols + 1 }, (_, c) => {
    const phi = split + (c / cols) * (Math.PI * 2 - split * 2)
    return waist(phi)
  })
  const legs = legLines(kit)
  // Above the thigh centre line the rounded hip still fills the skirt.
  const hips = SIDES.map(({ tag }) => kit.rig.restWorldOf('thigh' + tag).position)
  const hipRadius = wear.leg.radius * 1.25
  const room = hipRadius + 0.035
  const hipY = hips[0].y
  const kneeY = kit.rig.restWorldOf('shinL').position.y
  let prev: number[] = []
  for (let r = 0; r <= rows; r++) {
    const t = r / rows
    const y = top - length * t
    // How far out each column hangs: a gentle flare, pushed further wherever a leg is in the way.
    const reach = ring.map((p) => {
      const dx = p.x - cx
      const dz = p.z - cz
      const base = Math.hypot(dx, dz)
      const ux = dx / base
      const uz = dz / base
      let need = base * (1 + (0.047 + 0.19 * flare) * t * t + 0.045 * t)
      for (const hip of hips) {
        const dy = y - hip.y
        if (dy <= 0 || dy >= hipRadius) continue
        const along = (hip.x - cx) * ux + (hip.z - cz) * uz
        const off = (hip.x - cx) * uz - (hip.z - cz) * ux
        const reachSq = hipRadius ** 2 - dy ** 2 - off ** 2
        if (reachSq > 0) need = Math.max(need, along + Math.sqrt(reachSq) + 0.022)
      }
      for (const at of legs) {
        const leg = at(y)
        if (!leg) continue
        const lx = leg.x - cx
        const lz = leg.z - cz
        const along = lx * ux + lz * uz
        const off = Math.abs(lx * uz - lz * ux)
        // Wide of the leg, the cloth still has to curve round it, so the clearance fades out.
        const wide = room * 2.2
        if (along > 0 && off < wide) need = Math.max(need, along + Math.sqrt(Math.max(0, wide * wide - off * off)) * (room / wide) + room * 0.25)
      }
      // A tailored waist meets its matching ring exactly. Release the
      // first few rows gradually over the hips, then follow the legs.
      return base + (need - base) * smooth(top, hipY - 0.014, y)
    })
    // Smooth round the ring (never pulling in past a leg), and never narrower than the row above.
    for (let pass = 0; r > 0 && pass < 4; pass++) {
      const copy = reach.slice()
      for (let c = 0; c <= cols; c++) reach[c] = Math.max(copy[c], (copy[Math.max(0, c - 1)] + copy[c] * 2 + copy[Math.min(cols, c + 1)]) / 4)
    }
    if (prev.length) for (let c = 0; c <= cols; c++) reach[c] = Math.max(reach[c], prev[c])
    prev = reach
    ring.forEach((p, c) => {
      const dx = p.x - cx
      const dz = p.z - cz
      const base = Math.hypot(dx, dz)
      verts.push(cx + (dx / base) * reach[c], y, cz + (dz / base) * reach[c])
    })
  }
  // Ease the drape over the knees and break up the stiff, straight
  // fall below them. Keep the join and the finished edge in place.
  for (let pass = 0; pass < 6; pass++) {
    const old = verts.slice()
    const stride = (cols + 1) * 3
    for (let i = stride; i < old.length - stride; i++) {
      if (i % 3 === 1) continue
      verts[i] = (old[i - stride] + 2 * old[i] + old[i + stride]) / 4
    }
  }
  for (let r = 1; r <= rows; r++) {
    const t = r / rows
    for (let c = 0; c <= cols; c++) {
      const i = (r * (cols + 1) + c) * 3
      const phi = c / cols * 2 * Math.PI
      const fold = (0.025 * Math.sin(8 * phi) + 0.012 * Math.cos(13 * phi)) * t * t + t ** 3 * 0.038 * flare
      verts[i] += (verts[i] - cx) * fold
      verts[i + 2] += (verts[i + 2] - cz) * fold
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c
      const b = a + cols + 1
      index.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3))
  geo.setIndex(index)
  // A second skin just inside, facing in, so the coat has a lining from behind.
  const inner = geo.clone()
  const pos = inner.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const x = cx + (pos.getX(i) - cx) * 0.985
    const z = cz + (pos.getZ(i) - cz) * 0.985
    pos.setXYZ(i, x, pos.getY(i), z)
  }
  const flipped: number[] = []
  for (let i = 0; i < index.length; i += 3) flipped.push(index[i], index[i + 2], index[i + 1])
  inner.setIndex(flipped)
  // The skirt swings with the legs: the waist stays on the body, and lower down each side
  // follows its own thigh, blending across the back so the cloth never tears.
  const weigh = (p: Vector3): [string, number][] => {
    // The outside seam must ride up with a lifted knee, even in
    // a deep crouch. The front and back fall more freely.
    const side = smooth(0.04, hips[0].x + hipRadius, Math.abs(p.x - cx))
    const follow = smooth(top - 0.002, hipY - 0.065, p.y)
    const leg = Math.min(1, (0.45 + 0.55 * side) * follow + 0.18 * smooth(hipY, kneeY, p.y))
    // Each front panel belongs wholly to its own side, so the coat parts as the legs move apart;
    // round the back the two sides blend.
    const angle = Math.atan2(p.x - cx, p.z - cz)
    const left = Math.cos(angle) > 0 ? (angle > 0 ? 1 : 0) : smooth(-0.35, 0.35, Math.sin(angle))
    // Fade the shin's influence to zero at the centre back, where
    // the two thighs share the load. Never pull a shared seam apart.
    const shin = 0.54 * smooth(kneeY + 0.035, kneeY - 0.16, p.y) * Math.abs(2 * left - 1)
    return [
      [bone, 1 - leg],
      ['thighL', leg * (1 - shin) * left],
      ['thighR', leg * (1 - shin) * (1 - left)],
      [left >= 0.5 ? 'shinL' : 'shinR', leg * shin],
    ]
  }
  for (const g of [geo, inner]) {
    const welded = mergeVertices(g, 1e-5)
    welded.computeVertexNormals()
    kit.addBending(g === geo ? 'fabric' : 'dark', welded, weigh)
  }
  // Hem line along the bottom edge.
  const edge: Vector3[] = []
  for (let c = 0; c <= cols; c += 2) {
    const i = (rows * (cols + 1) + c) * 3
    edge.push(v(verts[i], verts[i + 1], verts[i + 2]))
  }
  kit.addBending(edges, tube(edge, edgeR, 96), weigh)
  // A finished edge down each front.
  for (const c of [0, cols]) {
    const front: Vector3[] = []
    for (let r = 0; r <= rows; r++) {
      const i = (r * (cols + 1) + c) * 3
      front.push(v(verts[i], verts[i + 1], verts[i + 2]))
    }
    kit.addBending(edges, tube(front, edgeR * 0.75, 48), weigh)
  }
}

/**
 * Each walking leg as a line from hip to knee to ankle at rest (character space), so a coat can hang
 * clear of it. Returns where the leg's centre is at a given height, or nothing above the hip.
 */
function legLines(kit: Kit): ((y: number) => Vector3 | null)[] {
  const at = (name: string) => (kit.rig.bones.has(name) ? kit.rig.restWorldOf(name).position.clone() : undefined)
  return SIDES.flatMap(({ tag }) => {
    const pts = [at(`thigh${tag}`), at(`shin${tag}`), at(`foot${tag}`)]
    if (pts.some((p) => !p)) return []
    const [hip, knee, ankle] = pts as Vector3[]
    return [
      (y: number) => {
        if (y > hip.y) return null
        const [a, b] = y > knee.y ? [hip, knee] : [knee, ankle]
        const k = Math.min(1, Math.max(0, (a.y - y) / (a.y - b.y)))
        return a.clone().lerp(b, k)
      },
    ]
  })
}

/** Neckwear sits over any garment, so it rides out past the cloth (as belts do). */
const OVER = 0.05

/** A crab's head curves back behind its belly. Let neckwear bridge the two
 * surfaces and hang from the front of the dressed body, including thick knits. */
function neckwear(kit: Kit, wear: Wearable) {
  const neck = collarLine(wear, kit.visual.motif)
  const crab = wear.race === 'crab'
  let front = 0
  kit.eachTorsoPoint(wear.torso.bone, (p) => {
    if (p.y >= wear.torso.belt) front = Math.max(front, p.z)
  })
  front += crab ? 0.034 : 0.014
  const seat = (phi: number, lift: number, drop = 0) => {
    const angle = Math.abs(phi)
    const p = onBody(neck.host, neck.y(angle), phi, lift).at
    // Bring the centre out over the belly without widening the shoulders.
    const blend = 1 - smooth(0.2, 1.15, angle)
    p.z += Math.max(0, front - p.z) * blend
    p.y -= drop * blend
    return p
  }
  const band = (gap: number, lift: number, drop: number) => Array.from({ length: 49 }, (_, i) => {
    const phi = gap + (2 * Math.PI - 2 * gap) * i / 48
    return seat(phi > Math.PI ? phi - 2 * Math.PI : phi, lift, drop)
  })
  return { crab, bone: neck.bone, front, seat, band }
}

/** A loop with a metal clip and a rigid card. Keep the two ends of the
 * lanyard attached to the clip even when the upper body turns. */
export function lanyard(kit: Kit, wear: Wearable): void {
  const { crab, bone, front, band } = neckwear(kit, wear)
  const strap = band(0.53, 0.07, 0)
  const shoulder = strap[0]
  const clip = v(0, shoulder.y - (crab ? 0.09 : 0.155), Math.max(front, shoulder.z) + 0.018)
  const mid = shoulder.clone().lerp(clip, 0.5)
  mid.z = clip.z
  kit.addWorld(bone, 'fabric', tube([clip, mid, ...strap, v(-mid.x, mid.y, mid.z), clip], 0.012, 128))
  const box = (tone: 'trim' | 'soft' | 'paint' | 'dark', w: number, h: number, d: number, x: number, y: number, z: number) =>
    kit.addWorld(bone, tone, panel(w, h, d, Math.min(h / 3, 0.011), 1).translate(clip.x + x, clip.y + y, clip.z + z))
  box('soft', 0.124, 0.148, 0.012, 0, -0.094, 0)
  box('paint', 0.125, 0.036, 0.015, 0, -0.037, 0)
  box('trim', 0.026, 0.048, 0.018, 0, -0.012, 0.005)
  kit.addWorld(bone, 'trim', stud(clip.clone().add(v(0, 0, 0.008)), v(0, 0, 1), 0.019))
  kit.addWorld(bone, 'trim', roundedFrame(0.038, 0.029, 0.008, 0.004).translate(0, clip.y, clip.z + 0.009))
  kit.addWorld(bone, 'paint', stud(clip.clone().add(v(-0.031, -0.083, 0.006)), v(0, 0, 1), 0.018))
  box('dark', 0.05, 0.009, 0.004, 0.019, -0.076, 0.007)
  box('dark', 0.038, 0.007, 0.004, 0.013, -0.093, 0.007)
  for (let i = 0; i < 13; i++) box('dark', i % 3 ? 0.003 : 0.006, 0.018, 0.004, (i - 6) * 0.007, -0.143, 0.007)
  box('dark', 0.056, 0.009, 0.004, -0.013, -0.12, 0.007)
}

/** A hanging strip continues down past the body instead of folding back
 * underneath it. Adjacent colour blocks share the exact same cross-section. */
function hangingStrip(start: Vector3, length: number, sway: number, fall: number) {
  const point = (t: number) => start.clone().add(v(sway * smooth(0, 1, t), -length * t, fall * smooth(0, 1, t)))
  const block = (a: number, b: number, depth = 0.022) => {
    const geo = new BoxGeometry(0.096, 1, depth, 8, 2, 1)
    const pos = geo.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const t = a + (b - a) * (0.5 - pos.getY(i))
      const p = point(t)
      const x = pos.getX(i)
      const ripple = 0.007 * Math.cos(x * 87 + t * 4) * (0.3 + 0.7 * t)
      pos.setXYZ(i, p.x + x, p.y, p.z + pos.getZ(i) + ripple)
    }
    geo.computeVertexNormals()
    return geo
  }
  const fringe = (kit: Kit, bone: string) => {
    const end = point(1)
    for (let k = 0; k < 6; k++) {
      kit.addWorld(bone, 'fabric', placed(new CylinderGeometry(0.006, 0.004, 0.044, 6), end.clone().add(v((k - 2.5) * 0.016, -0.022, 0))))
    }
  }
  return { block, fringe }
}

export function scarf(kit: Kit, wear: Wearable): void {
  const { crab, bone, seat, band } = neckwear(kit, wear)
  const drop = crab ? 0.062 : 0
  for (const [rise, lift, radius] of [[0, 0.07, 0.05], [0.05, 0.09, 0.046]]) {
    kit.addWorld(bone, 'fabric', piping(band(0, lift, drop).slice(0, -1).map((p) => p.add(v(0, rise, 0))), radius))
  }
  const knot = seat(0.23, 0.09, drop).add(v(0, 0, 0.05))
  kit.addWorld(bone, 'fabric', stud(knot, v(0, 0, 1), 0.076, 0.06, 0.05))
  for (const s of [-1, 1]) {
    const start = knot.clone().add(v(s * 0.034, -0.016, -s * 0.015))
    const len = (s < 0 ? 0.36 : 0.28) * (crab ? 0.83 : 1)
    const strip = hangingStrip(start, len, s * 0.034, crab ? -0.024 : -0.065)
    const steps = s < 0 ? 10 : 8
    for (let i = 0; i < steps; i++) {
      kit.addWorld(bone, kit.visual.print === 'stripes' && i % 3 === 1 ? 'seam' : 'fabric', strip.block(i / steps, (i + 1) / steps))
    }
    if (kit.visual.construction >= 2) strip.fringe(kit, bone)
  }
}

/**
 * A cape: hung from the shoulders, falling down the back nearly to the ground, clear of the
 * body and legs, clasped at the collar. Lined in the accent colour; construction 2 adds a trim
 * edge, 3 a high collar.
 */
export function cape(kit: Kit, wear: Wearable): void {
  const neck = collarLine(wear, 'cape')
  const { construction: n } = kit.visual
  const crab = wear.race === 'crab'
  const ground = kit.rig.restWorldOf('footL').position.y - wear.leg.ankle
  const cols = 60
  const rows = 20
  const spread = crab ? 1.35 : 1.3
  const tops = Array.from({ length: cols + 1 }, (_, c) => {
    const phi = Math.PI - spread + (c / cols) * spread * 2
    const a = phi > Math.PI ? phi - Math.PI * 2 : phi
    return onBody(neck.host, neck.y(Math.abs(a)) + 0.01, a, OVER + 0.02).at
  })
  const k = neck.host.key(neck.host.sAt(tops[0].y))
  const centre = v(k.x ?? 0, 0, k.z ?? 0)
  const top = Math.max(...tops.map((p) => p.y))
  const length = top - ground - 0.08
  const torso = wear.torso
  const legs = legLines(kit)
  const verts: number[] = []
  const index: number[] = []
  let prev: number[] = []
  for (let r = 0; r <= rows; r++) {
    const t = r / rows
    const reach = tops.map((p) => {
      const dx = p.x - centre.x
      const dz = p.z - centre.z
      const base = Math.hypot(dx, dz)
      const ux = dx / base
      const uz = dz / base
      const y = p.y - length * t
      let need = base * (1 + 0.9 * t)
      // Clear of the torso where it is wider below the shoulders.
      if (y > torso.bottom && y < torso.top) {
        const body = onBody(torso.loft, y, Math.atan2(ux, uz), OVER + 0.04).at
        need = Math.max(need, (body.x - centre.x) * ux + (body.z - centre.z) * uz)
      }
      for (const at of legs) {
        const leg = at(y)
        if (!leg) continue
        const along = (leg.x - centre.x) * ux + (leg.z - centre.z) * uz
        if (along > 0) need = Math.max(need, along + wear.leg.radius + 0.08)
      }
      return need
    })
    for (let pass = 0; pass < 3; pass++) {
      const copy = reach.slice()
      for (let c = 0; c <= cols; c++) reach[c] = Math.max(copy[c], (copy[Math.max(0, c - 1)] + copy[c] * 2 + copy[Math.min(cols, c + 1)]) / 4)
    }
    if (prev.length) for (let c = 0; c <= cols; c++) reach[c] = Math.max(reach[c], prev[c])
    prev = reach
    tops.forEach((p, c) => {
      const dx = p.x - centre.x
      const dz = p.z - centre.z
      const base = Math.hypot(dx, dz)
      // Soft folds: a gentle wave across the width that grows toward the hem.
      const fold = 1 + 0.09 * t * Math.cos((c / cols) * Math.PI * 10)
      verts.push(centre.x + (dx / base) * reach[c] * fold, p.y - length * t, centre.z + (dz / base) * reach[c] * fold)
    })
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c
      const b = a + cols + 1
      index.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3))
  geo.setIndex(index)
  const inner = geo.clone()
  const pos = inner.getAttribute('position')
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, centre.x + (pos.getX(i) - centre.x) * 0.985, pos.getY(i), centre.z + (pos.getZ(i) - centre.z) * 0.985)
  const flipped: number[] = []
  for (let i = 0; i < index.length; i += 3) flipped.push(index[i], index[i + 2], index[i + 1])
  inner.setIndex(flipped)
  for (const [g, tone] of [[geo, 'fabric'], [inner, 'soft']] as const) {
    const welded = mergeVertices(g, 1e-5)
    welded.computeVertexNormals()
    kit.addWorld(torso.bone, tone, welded)
  }
  if (n >= 2) {
    const edge = (pick: (r: number) => number, count: number) => {
      const pts: Vector3[] = []
      for (let i = 0; i <= count; i++) {
        const at = pick(i) * 3
        pts.push(v(verts[at], verts[at + 1], verts[at + 2]))
      }
      return tube(pts, 0.012, count * 3)
    }
    kit.addWorld(torso.bone, 'trim', edge((c) => rows * (cols + 1) + c, cols))
    kit.addWorld(torso.bone, 'trim', edge((r) => r * (cols + 1), rows))
    kit.addWorld(torso.bone, 'trim', edge((r) => r * (cols + 1) + cols, rows))
  }
  // The clasp at the collar front, and a cord from it to each shoulder.
  const clasp = onBody(neck.host, neck.y(0), 0, OVER + 0.03)
  kit.addWorld(neck.bone, 'trim', stud(clasp.at, clasp.normal, 0.04, 0.04, 0.02))
  kit.addWorld(neck.bone, 'accent', stud(clasp.at.clone().addScaledVector(clasp.normal, 0.015), clasp.normal, 0.018, 0.018, 0.012))
  for (const { s } of SIDES) {
    const pts = [0, 0.5, 1].map((t) => onBody(neck.host, neck.y(t * (Math.PI - spread)), s * t * (Math.PI - spread), OVER + 0.025).at)
    kit.addWorld(neck.bone, 'trim', tube(pts, 0.009, 24))
  }
  if (n >= 3) {
    // A stand-up collar behind the head.
    for (let i = 0; i < 3; i++) {
      const pts: Vector3[] = []
      for (let c = 0; c <= 24; c++) {
        const phi = Math.PI - 1.4 + (c / 24) * 2.8
        const a = phi > Math.PI ? phi - Math.PI * 2 : phi
        pts.push(onBody(neck.host, neck.y(Math.abs(a)) + 0.03 + i * 0.04, a, OVER + 0.03 + i * 0.012).at)
      }
      kit.addWorld(neck.bone, i === 2 ? 'trim' : 'fabric', tube(pts, 0.025, 48))
    }
  }
}

/** Kente blocks down a stole, in order: gold, green, gold, red, black, then round again. */
const KENTE: ('fabric' | 'seam' | 'soft' | '#16130f')[] = ['fabric', 'seam', 'fabric', 'soft', '#16130f', 'fabric', 'seam', 'soft']

/**
 * A kente stole: a woven band round the back of the neck and two long ends hanging straight down
 * the front, either side of the middle, in blocks of gold (main), green (trim), red (accent) and
 * black, each block crossed by a narrow stripe. Construction 2 and up adds a fringe at both ends.
 */
export function stole(kit: Kit, wear: Wearable): void {
  const { crab, bone, front, band } = neckwear(kit, wear)
  const collar = band(crab ? 0.2 : 0.3, 0.069, crab ? 0.034 : 0)
  kit.addWorld(bone, 'fabric', tube(collar, 0.03, 120))
  for (const start of [collar[0], collar[collar.length - 1]]) {
    const strip = hangingStrip(v(start.x, start.y, Math.max(front, start.z) + 0.014), crab ? 0.31 : 0.42, 0, crab ? 0 : -0.046)
    const steps = 12
    for (let i = 0; i < steps; i++) {
      const colour = KENTE[i % KENTE.length]
      const block = strip.block(i / steps, (i + 1) / steps)
      if (colour === '#16130f') kit.addFixedWorld(bone, colour, block)
      else kit.addWorld(bone, colour, block)
      const stripe = strip.block((i + 0.39) / steps, (i + 0.61) / steps, 0.025)
      if (colour === 'fabric') kit.addFixedWorld(bone, '#16130f', stripe)
      else kit.addWorld(bone, 'fabric', stripe)
    }
    if (kit.visual.construction >= 2) strip.fringe(kit, bone)
  }
}
