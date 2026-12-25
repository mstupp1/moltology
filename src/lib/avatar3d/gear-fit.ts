/**
 * One fit for everything worn on the trunk. A map of how far the body reaches at each angle and
 * height, including whatever is already worn there, so a cape clears a puffer and a scarf clears
 * the shell's spines without any piece knowing about the others.
 */
import { Mesh, SkinnedMesh, Vector3, type BufferGeometry } from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Kit } from './gear-kit'
import { smooth, v } from './gear-kit'
import { surfacePatch } from './parts'
import type { Wearable } from './rig'
import { collarLine, dressForm } from './tailoring'

const TAU = Math.PI * 2
const ANGLES = 72
const DY = 0.02
const ROWS = 112

export interface BodyMap {
  /** The upright line everything is measured from. */
  centre: { x: number; z: number }
  /** How far the dressed body reaches at a bearing (0 is the front) and height. */
  radius: (bearing: number, y: number) => number
  /** Push a point straight out until it clears the body by `gap`. */
  outside: (p: Vector3, gap: number) => Vector3
}

export function bodyMap(kit: Kit, wear: Wearable, bones: string[] = [wear.torso.bone, wear.head.bone]): BodyMap {
  const { loft, belt } = wear.torso
  const centre = { x: 0, z: loft.key(loft.sAt(belt)).z ?? 0 }
  let cells = new Float32Array(ANGLES * ROWS)
  const put = (p: Vector3) => {
    const row = Math.round(p.y / DY)
    if (row < 0 || row >= ROWS) return
    const turn = Math.atan2(p.x - centre.x, p.z - centre.z) / TAU
    const id = row * ANGLES + ((Math.round(turn * ANGLES) + ANGLES) % ANGLES)
    cells[id] = Math.max(cells[id], Math.hypot(p.x - centre.x, p.z - centre.z))
  }
  const p = new Vector3()
  const scan = (mesh: Mesh, bone?: string) => {
    const pos = mesh.geometry.getAttribute('position')
    const rest = bone ? kit.rig.restWorldOf(bone) : undefined
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i)
      if (rest) p.applyQuaternion(rest.quaternion).add(rest.position)
      put(p)
    }
  }
  for (const bone of bones) {
    for (const child of kit.rig.bone(bone).children) if (child instanceof Mesh && child.visible) scan(child, bone)
  }
  for (const child of kit.rig.root.children) {
    if (child instanceof SkinnedMesh && child.name.startsWith('gear:')) scan(child)
  }
  // Points are sparser than the grid in places. Close the gaps, then ease the steps between
  // neighbours without ever dropping below what was measured.
  const pass = (mix: (at: number, near: number[]) => number) => {
    const next = new Float32Array(cells.length)
    for (let r = 0; r < ROWS; r++) {
      for (let a = 0; a < ANGLES; a++) {
        const at = (dr: number, da: number) => cells[Math.min(ROWS - 1, Math.max(0, r + dr)) * ANGLES + ((a + da + ANGLES) % ANGLES)]
        next[r * ANGLES + a] = mix(at(0, 0), [at(0, -1), at(0, 1), at(-1, 0), at(1, 0)])
      }
    }
    cells = next
  }
  pass((at, near) => Math.max(at, ...near))
  for (let i = 0; i < 2; i++) pass((at, [a, b]) => Math.max(at, (a + b) / 2))
  const radius = (bearing: number, y: number) => {
    const a = ((bearing / TAU) * ANGLES + ANGLES * 2) % ANGLES
    const r = Math.min(ROWS - 1.001, Math.max(0, y / DY))
    const [a0, r0] = [Math.floor(a), Math.floor(r)]
    const at = (dr: number, da: number) => cells[(r0 + dr) * ANGLES + ((a0 + da) % ANGLES)]
    const [fa, fr] = [a - a0, r - r0]
    return (at(0, 0) * (1 - fa) + at(0, 1) * fa) * (1 - fr) + (at(1, 0) * (1 - fa) + at(1, 1) * fa) * fr
  }
  return {
    centre,
    radius,
    outside: (q, gap) => {
      const dx = q.x - centre.x
      const dz = q.z - centre.z
      const now = Math.hypot(dx, dz)
      const need = radius(Math.atan2(dx, dz), q.y) + gap
      return now >= need || now < 1e-6 ? q : q.set(centre.x + (dx / now) * need, q.y, centre.z + (dz / now) * need)
    },
  }
}

/**
 * Where neckwear sits: along the top edge of a garment, whether or not one is worn. On a lobster
 * it climbs a little at the sides so it lies over the shoulder joint instead of through it.
 */
export function neckSeat(kit: Kit, wear: Wearable) {
  const crab = wear.race === 'crab'
  const collar = collarLine(wear).y
  const map = bodyMap(kit, wear)
  const hem = Math.min(wear.torso.bottom, wear.torso.belt) - 0.04
  const form = dressForm(wear, (phi) => collar(phi) + (crab ? 0 : 0.045 * smooth(0.6, 1.35, phi)), hem)
  /** `phi` from the front, `gap` off whatever is worn underneath, `drop` further down the body. */
  const seat = (phi: number, gap: number, drop = 0) => {
    const height = form.at(phi, 1).y - hem
    return map.outside(form.at(phi, 1 - drop / height, 0.006), gap)
  }
  return { crab, map, form, seat }
}

/**
 * A closed sweep round the body: no seam where the ends meet. `at(u, w)` runs round, then across;
 * `facing` is which way the middle of the sweep (u and w at a half) looks.
 */
export function loop(at: (u: number, w: number) => Vector3, cols: number, rows: number, facing = v(0, 0, -1)): BufferGeometry {
  const geo = surfacePatch(at, facing, cols, rows)
  for (const name of Object.keys(geo.attributes)) if (name !== 'position') geo.deleteAttribute(name)
  const welded = mergeVertices(geo, 1e-5)
  welded.computeVertexNormals()
  return welded
}
