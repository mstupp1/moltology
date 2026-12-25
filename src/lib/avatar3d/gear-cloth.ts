/**
 * Garments use the body's actual measurements. Close-fitting fabric follows
 * the shell, tailored jackets span the plates on a smooth form, and longer
 * pieces bend from the hip over the walking legs.
 */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Kit, SIDES, smooth, tube, v } from './gear-kit'
import type { Wearable } from './rig'
import { loftDetail } from './loft'
import { SWIMMERETS } from './species'
import { collarLine, tailoredJacket } from './tailoring'
import { bodice } from './gear-bodice'
import { sleeves } from './gear-fabric'
import { plush } from './gear-detail'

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
  // Anything with a skirt needs to start flaring above a crab's wide upper legs.
  const skirted = ['coat', 'robe', 'wrap', 'santa', 'elf', 'pilgrim'].includes(motif)
  const hem = skirted && wear.race === 'crab' ? belt - 0.025 : hip
  const neck = collarLine(wear, motif === 'tank')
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
  // The crab's skirt starts higher, so it needs that much more cloth to end at the same place.
  const extra = hem - hip
  if (motif === 'robe') skirt(kit, wear, hem, thigh + shin, 'trim', 0.011, waist)
  if (motif === 'wrap') skirt(kit, wear, hem, thigh * 0.57 + extra, 'seam', 0.007, waist)
  if (motif === 'santa') skirt(kit, wear, hem, thigh * 0.61 + extra, 'soft', 0.031, waist)
  if (motif === 'elf' || motif === 'pilgrim') skirt(kit, wear, hem, thigh * 0.51 + extra, 'soft', 0.007, waist)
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
  const cols = Math.round(96 * loftDetail())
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
      // Rounded pleats with narrow valleys, opening from the hips down. They only ever push out,
      // so a fold never dips back into a leg.
      const pleat = (0.5 + 0.5 * Math.cos(9 * phi + 0.35 * Math.sin(3 * phi))) ** 0.7
      const fold = (0.035 + 0.075 * flare) * pleat * smooth(0.05, 0.8, t) + t ** 3 * 0.03 * flare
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
  const fur = edgeR > 0.02
  kit.addBending(edges, fur ? plush(edge, edgeR) : tube(edge, edgeR, 128), weigh)
  // A finished edge down each front.
  for (const c of [0, cols]) {
    const front: Vector3[] = []
    for (let r = 0; r <= rows; r++) {
      const i = (r * (cols + 1) + c) * 3
      front.push(v(verts[i], verts[i + 1], verts[i + 2]))
    }
    kit.addBending(edges, fur ? plush(front, edgeR * 0.75) : tube(front, edgeR * 0.75, 48), weigh)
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
