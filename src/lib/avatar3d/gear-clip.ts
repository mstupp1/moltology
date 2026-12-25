/**
 * Finds the body showing through what it wears. Around the upright axis of the body, every worn
 * layer and every body part is sampled on a fine grid of angle and height; wherever a body part
 * reaches further out than the cloth or plate that covers that cell, it is poking through.
 * Renderer free, so the whole catalog can be checked in Node on every build, head shape and pose.
 */
import { Mesh, SkinnedMesh, Vector3, type BufferGeometry } from 'three'
import type { Character3D } from './character'

/** Body parts that belong under clothes. Arms, claws, antennae and the face reach past them by design. */
const COVERED = /^(chest|pelvis|tail|tailFan\d|thigh[LR]|shin[LR])$/

const ANGLES = 144
/** Grid step in height, and the longest edge left between two samples of one triangle. */
const STEP = 0.0125
/** How far out a part must reach before it counts: a hem resting on the shell is touching, not clipping. */
const TOLERANCE = 0.008

export interface GearClip {
  /** Share of the piece's covered cells with the body showing through, 0 to 1. */
  share: number
  /** The deepest crossing, in character units. */
  depth: number
  /** Body part responsible for most of it. */
  part: string
}

type Visit = (p: Vector3, bone: string) => void

const a = new Vector3()
const b = new Vector3()
const c = new Vector3()
const p = new Vector3()

/** Walk points over a mesh as posed, no further apart than the grid. */
function eachPoint(mesh: Mesh, boneOf: (vertex: number) => string, visit: Visit): void {
  const geo: BufferGeometry = mesh.geometry
  const index = geo.index
  if (!index) return
  const world = new Float32Array(geo.getAttribute('position').count * 3)
  for (let i = 0; i < world.length / 3; i++) mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).toArray(world, i * 3)
  for (let t = 0; t < index.count; t += 3) {
    const [i, j, k] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)]
    a.fromArray(world, i * 3)
    b.fromArray(world, j * 3)
    c.fromArray(world, k * 3)
    const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))
    const n = Math.min(24, Math.max(1, Math.ceil(longest / STEP)))
    const bone = boneOf(i)
    for (let u = 0; u <= n; u++) {
      for (let w = 0; w <= n - u; w++) {
        p.copy(a).multiplyScalar((n - u - w) / n).addScaledVector(b, u / n).addScaledVector(c, w / n)
        visit(p, bone)
      }
    }
  }
}

/** Every worn slot, with how much of the body shows through it in the pose the character holds now. */
export function gearClips(character: Character3D): Map<string, GearClip> {
  const { root, rig } = character
  root.updateMatrixWorld(true)
  const wear = rig.wear
  const out = new Map<string, GearClip>()
  if (!wear) return out
  const axis = rig.bone(wear.torso.bone).getWorldPosition(new Vector3())
  const cell = (q: Vector3) => {
    const angle = Math.atan2(q.x - axis.x, q.z - axis.z)
    return Math.round(q.y / STEP) * ANGLES + (((Math.round((angle / (Math.PI * 2)) * ANGLES) % ANGLES) + ANGLES) % ANGLES)
  }
  const reach = (q: Vector3) => Math.hypot(q.x - axis.x, q.z - axis.z)

  const body = new Map<number, { r: number; bone: string }>()
  for (const mesh of rig.meshes) {
    if (!mesh.visible) continue
    const skin = mesh instanceof SkinnedMesh ? mesh : null
    const own = mesh.name.split(':')[0]
    const boneOf = (i: number) => (skin ? skin.skeleton.bones[skin.geometry.getAttribute('skinIndex').getX(i)].name : own)
    if (!skin && !COVERED.test(own)) continue
    eachPoint(mesh, boneOf, (q, bone) => {
      if (!COVERED.test(bone)) return
      const id = cell(q)
      const r = reach(q)
      const seen = body.get(id)
      if (!seen || r > seen.r) body.set(id, { r, bone })
    })
  }

  // A sleeve or boot is its own tube, so only parts that wrap the trunk are measured.
  const layers = new Map<string, Map<number, number>>()
  root.traverse((node) => {
    if (!(node instanceof Mesh) || !node.name.startsWith('gear:')) return
    const [, key, bone] = node.name.split(':')
    if (bone !== 'bend' && bone !== wear.torso.bone && bone !== wear.head.bone) return
    const cells = layers.get(key) ?? new Map<number, number>()
    layers.set(key, cells)
    eachPoint(node, () => bone, (q) => {
      const id = cell(q)
      cells.set(id, Math.max(cells.get(id) ?? 0, reach(q)))
    })
  })

  for (const [key, cells] of layers) {
    let through = 0
    let depth = 0
    const blame = new Map<string, number>()
    for (const [id, r] of cells) {
      const under = body.get(id)
      if (!under || under.r <= r + TOLERANCE) continue
      through++
      depth = Math.max(depth, under.r - r)
      blame.set(under.bone, (blame.get(under.bone) ?? 0) + 1)
    }
    const part = [...blame].sort((x, y) => y[1] - x[1])[0]?.[0] ?? ''
    out.set(key, { share: through / cells.size, depth, part })
  }
  return out
}
