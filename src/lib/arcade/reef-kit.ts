/**
 * Shapes for the arcade's reefs, built in code: bevelled stone, sea stacks, corals, sponges, kelp,
 * seagrass, fish and jellies. Every shape is smooth shaded with its own light and dark painted into
 * vertex colours, so it looks finished before any painted texture arrives. Build each once and draw
 * it many times with `scatter`.
 */
import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Object3D,
  PlaneGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'
import type { Material } from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type Rand = () => number
type Tone = Color | string

export const STONE = ['#6d7f8c', '#7b8890', '#67778a', '#838a94']
export const CORALS = ['#ff6f61', '#ff9f43', '#f78fb3', '#c56cf0', '#ffd166', '#5fd6c4']

/** Colour every vertex from its place in the shape. */
export function paint(geometry: BufferGeometry, at: (p: Vector3, n: Vector3, out: Color) => void): BufferGeometry {
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals()
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const colors = new Float32Array(position.count * 3)
  const p = new Vector3()
  const n = new Vector3()
  const c = new Color()
  for (let i = 0; i < position.count; i++) {
    at(p.fromBufferAttribute(position, i), n.fromBufferAttribute(normal, i), c)
    colors.set([c.r, c.g, c.b], i * 3)
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  return geometry
}

/** Fade from one colour at `low` to another at `high`, up the shape. */
export function shade(geometry: BufferGeometry, bottom: Tone, top: Tone, low: number, high: number): BufferGeometry {
  const a = new Color(bottom)
  const b = new Color(top)
  return paint(geometry, (p, _n, out) => out.copy(a).lerp(b, Math.max(0, Math.min(1, (p.y - low) / (high - low || 1)))))
}

/** Join pieces into one drawable shape (indexed, position + normal + uv + colour). */
export function join(parts: BufferGeometry[]): BufferGeometry {
  const ready = parts.map((part) => {
    const g = part.index ? part : mergeVertices(part)
    if (!g.getAttribute('normal')) g.computeVertexNormals()
    if (!g.getAttribute('uv')) g.setAttribute('uv', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2))
    if (!g.getAttribute('color')) paint(g, (_p, _n, out) => out.set('#ffffff'))
    return g
  })
  const merged = mergeGeometries(ready)!
  for (const g of new Set([...parts, ...ready])) g.dispose()
  return merged
}

/**
 * A stone: a ball cut by random flat planes with the corners rounded over, which gives broad faces
 * and soft bevels. Darker underneath and in the hollows.
 */
export function stone(radius: number, rand: Rand, { cuts = 13, detail = 4, color = STONE[0] as Tone, squash = 1 } = {}): BufferGeometry {
  const ball = new IcosahedronGeometry(1, detail)
  ball.deleteAttribute('uv')
  ball.deleteAttribute('normal')
  const geometry = mergeVertices(ball, 1e-3)
  ball.dispose()
  const planes = Array.from({ length: cuts }, () => {
    const n = new Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize()
    return { n, d: 0.72 + rand() * 0.28 }
  })
  const position = geometry.getAttribute('position')
  const v = new Vector3()
  const reach = new Float32Array(position.count)
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i).normalize()
    let sum = 1
    for (const { n, d } of planes) {
      const facing = v.dot(n)
      if (facing > 0.05) sum += Math.pow(facing / d, 16)
    }
    const r = Math.pow(sum, -1 / 16) * (1 + 0.02 * Math.sin(v.x * 9 + v.y * 7) * Math.sin(v.z * 8))
    reach[i] = r
    position.setXYZ(i, v.x * r * radius, v.y * r * radius * squash, v.z * r * radius)
  }
  geometry.computeVertexNormals()
  const base = new Color(color)
  let i = 0
  return paint(geometry, (p, n, out) => {
    const under = 0.62 + 0.38 * Math.min(1, Math.max(0, n.y * 0.6 + 0.6))
    const edge = 0.82 + (reach[i++] - 0.8) * 1.1
    out.copy(base).multiplyScalar(under * edge * (0.95 + 0.05 * Math.sin(p.x * 13 + p.y * 9)))
  })
}

/**
 * A sea stack standing from y = 0 (its rounded cap) down to -`length`: weathered layers of rock,
 * each a different many-sided slab with a worn ledge between. Turn it over for one hanging down.
 */
export function seaStack(length: number, radius: number, rand: Rand, color: Tone = STONE[0]): BufferGeometry {
  const around = 26
  const layers: { from: number; sides: { a: number; d: number }[]; shift: [number, number]; tone: number }[] = []
  for (let at = 0; at < length; at += 0.65 + rand() * 0.75) {
    const n = 6 + Math.floor(rand() * 3)
    const turn = rand() * Math.PI
    layers.push({
      from: at,
      sides: Array.from({ length: n }, (_, i) => ({ a: turn + ((i + (rand() - 0.5) * 0.5) / n) * Math.PI * 2, d: 0.86 + rand() * 0.18 })),
      shift: [(rand() - 0.5) * 0.1, (rand() - 0.5) * 0.14],
      tone: 0.86 + rand() * 0.24,
    })
  }
  const rows: number[] = [0, 0.03, 0.09, 0.18, 0.3]
  for (let y = 0.42; y < length; y += 0.12) rows.push(y)
  const radiusAt = (layer: (typeof layers)[number], a: number) => {
    let sum = 1e-6
    for (const s of layer.sides) {
      const facing = Math.cos(a - s.a)
      if (facing > 0.05) sum += Math.pow(facing / s.d, 14)
    }
    return Math.pow(sum, -1 / 14)
  }
  const position: number[] = []
  const tones: number[] = []
  const index: number[] = []
  rows.forEach((y, row) => {
    let k = layers.findIndex((l) => l.from > y) - 1
    if (k < 0) k = layers.length - 1
    const layer = layers[k]
    const after = layers[Math.min(layers.length - 1, k + 1)]
    const ends = after === layer ? length + 9 : after.from
    // Worn in where two layers meet.
    const seam = Math.min(1, Math.min(y - layer.from, ends - y) / 0.16)
    const wear = k === 0 && y < 0.3 ? 1 : 0.88 + 0.12 * Math.sin((Math.max(0, seam) * Math.PI) / 2)
    const cap = y < 0.3 ? Math.sqrt(Math.max(0, 1 - (1 - y / 0.3) ** 2)) : 1
    for (let i = 0; i < around; i++) {
      const a = (i / around) * Math.PI * 2
      const r = radius * radiusAt(layer, a) * wear * (0.35 + 0.65 * cap) * (y === 0 ? 0 : 1) * (1 + 0.025 * Math.sin(a * 5 + y * 6))
      position.push(Math.cos(a) * r + layer.shift[0], -y, Math.sin(a) * r + layer.shift[1])
      tones.push(layer.tone * (0.6 + 0.4 * Math.max(0, seam)))
      if (row > 0) {
        const j = (i + 1) % around
        const up = (row - 1) * around
        const here = row * around
        index.push(up + i, up + j, here + i, up + j, here + j, here + i)
      }
    }
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  const base = new Color(color)
  let i = 0
  return paint(geometry, (_p, n, out) => out.copy(base).multiplyScalar(tones[i++] * (0.8 + 0.2 * Math.max(0, n.y))))
}

/** Branching coral about `height` tall, growing from y = 0. `fan` flattens it into a sea fan. */
export function branchCoral(height: number, rand: Rand, color: Tone = CORALS[0], { depth = 3, fan = false } = {}): BufferGeometry {
  const parts: BufferGeometry[] = []
  const base = new Color(color)
  const deep = base.clone().multiplyScalar(0.45)
  const bright = base.clone().lerp(new Color('#fff3e0'), 0.45)
  const up = new Vector3(0, 1, 0)
  const turn = new Object3D()
  const grow = (from: Vector3, dir: Vector3, length: number, width: number, level: number) => {
    const tip = level === 0
    const stem = new CylinderGeometry(tip ? width * 0.55 : width * 0.78, width, length, 6, 1, true)
    stem.translate(0, length / 2, 0)
    const end = from.clone().addScaledVector(dir, length)
    const knob = new SphereGeometry(tip ? width * 0.78 : width * 0.8, 6, 4)
    knob.translate(0, length, 0)
    for (const g of [stem, knob]) {
      turn.quaternion.setFromUnitVectors(up, dir)
      g.applyQuaternion(turn.quaternion)
      g.translate(from.x, from.y, from.z)
      parts.push(paint(g, (p, _n, out) => {
        const t = Math.max(0, Math.min(1, p.y / height))
        out.copy(deep).lerp(base, Math.min(1, t * 2)).lerp(bright, Math.max(0, t - 0.55) * 1.6 + (tip ? 0.18 : 0))
      }))
    }
    if (level === 0) return
    const sprouts = level > 1 && rand() < 0.35 ? 3 : 2
    for (let i = 0; i < sprouts; i++) {
      const lean = sprouts === 2 ? (i ? 1 : -1) : i - 1
      const next = dir.clone()
      next.x += lean * (0.5 + rand() * 0.25)
      next.z += fan ? (rand() - 0.5) * 0.08 : (rand() - 0.5) * 1.1
      next.y += 0.15
      grow(end, next.normalize(), length * (0.68 + rand() * 0.14), width * 0.74, level - 1)
    }
  }
  const width = height * (fan ? 0.045 : 0.075)
  const trunks = fan ? 1 : 2 + Math.floor(rand() * 2)
  for (let i = 0; i < trunks; i++) {
    const a = (i / trunks) * Math.PI * 2 + rand()
    const dir = new Vector3(trunks === 1 ? 0 : Math.cos(a) * 0.35, 1, fan ? 0 : Math.sin(a) * 0.35).normalize()
    grow(new Vector3(trunks === 1 ? 0 : Math.cos(a) * width, 0, fan ? 0 : Math.sin(a) * width), dir, height * (fan ? 0.3 : 0.36), width, depth - (fan ? 0 : 1))
  }
  return join(parts)
}

/** A cluster of tube sponges: open-ended pipes with pale rims and dark insides. */
export function tubeSponge(height: number, rand: Rand, color: Tone = CORALS[4]): BufferGeometry {
  const parts: BufferGeometry[] = []
  const base = new Color(color)
  const count = 3 + Math.floor(rand() * 3)
  for (let i = 0; i < count; i++) {
    const h = height * (i === 0 ? 1 : 0.45 + rand() * 0.4)
    const r = height * (0.11 + rand() * 0.04)
    const profile = [
      [0.72, 0],
      [0.86, 0.3],
      [0.95, 0.65],
      [1.06, 0.94],
      [1.02, 1],
      [0.78, 0.98],
      [0.66, 0.85],
      [0.5, 0.6],
    ].map(([x, y]) => new Vector2(x * r, y * h))
    const tube = new LatheGeometry(profile, 11)
    const a = (i / count) * Math.PI * 2 + rand()
    const out = i === 0 ? 0 : r * 1.6
    paint(tube, (p, n, c) => {
      const t = p.y / h
      const inside = Math.hypot(p.x, p.z) < r * 0.8 && t > 0.55
      c.copy(base).multiplyScalar(inside ? 0.28 : 0.5 + 0.5 * t)
      if (t > 0.92 && !inside) c.lerp(new Color('#fff2d8'), 0.45)
      c.multiplyScalar(0.92 + 0.08 * n.y)
    })
    tube.rotateZ((rand() - 0.5) * 0.35 - Math.cos(a) * (i ? 0.2 : 0))
    tube.translate(Math.cos(a) * out, 0, Math.sin(a) * out)
    parts.push(tube)
  }
  return join(parts)
}

/** A round head of brain coral, grooved all over, sitting at y = 0. */
export function brainCoral(radius: number, rand: Rand, color: Tone = CORALS[2]): BufferGeometry {
  const geometry = new SphereGeometry(radius, 34, 14, 0, Math.PI * 2, 0, Math.PI * 0.55)
  const position = geometry.getAttribute('position')
  const v = new Vector3()
  const seed = rand() * 20
  const groove = (p: Vector3) => {
    const u = Math.atan2(p.z, p.x) * 3
    const w = (p.y / radius) * 7
    return Math.sin(u * 2 + Math.sin(w * 1.3 + seed) * 2.2) * Math.sin(w * 1.6 + Math.sin(u * 1.5 + seed) * 1.7)
  }
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i)
    const k = 1 + groove(v) * 0.035
    position.setXYZ(i, v.x * k * 1.1, v.y * k * 0.82, v.z * k)
  }
  geometry.computeVertexNormals()
  const base = new Color(color)
  return paint(geometry, (p, n, out) => out.copy(base).multiplyScalar((0.72 + groove(p) * 0.28) * (0.5 + 0.5 * Math.max(0, n.y + 0.4))))
}

/** An anemone: a stubby foot with a crown of soft arms (draw it with a swaying material). */
export function anemone(radius: number, rand: Rand, color: Tone = CORALS[2], tips: Tone = '#fff1f6'): BufferGeometry {
  const parts: BufferGeometry[] = []
  const foot = new CylinderGeometry(radius * 0.62, radius * 0.75, radius * 0.6, 14, 1)
  foot.translate(0, radius * 0.3, 0)
  const base = new Color(color)
  const tip = new Color(tips)
  parts.push(shade(foot, base.clone().multiplyScalar(0.35), base.clone().multiplyScalar(0.7), 0, radius * 0.6))
  const arms = 22
  for (let i = 0; i < arms; i++) {
    const ring = i % 2
    const a = (i / arms) * Math.PI * 2
    const out = radius * (ring ? 0.55 : 0.3)
    const lean = ring ? 0.75 : 0.35
    const length = radius * (0.85 + rand() * 0.4)
    const arm = new CylinderGeometry(radius * 0.05, radius * 0.1, length, 5, 3)
    arm.translate(0, length / 2, 0)
    const bend = arm.getAttribute('position')
    for (let k = 0; k < bend.count; k++) bend.setX(k, bend.getX(k) + (bend.getY(k) / length) ** 2 * radius * 0.25)
    arm.rotateZ(-lean)
    arm.rotateY(-a)
    arm.translate(Math.cos(a) * out, radius * 0.55, Math.sin(a) * out)
    arm.computeVertexNormals()
    parts.push(paint(arm, (p, _n, c) => c.copy(base).lerp(tip, Math.max(0, Math.min(1, (p.y / radius - 0.7) * 0.9)))))
  }
  return join(parts)
}

/**
 * Kelp `height` tall: a thin stalk with ruffled blades up both sides, dark at the root and gold
 * where the light comes through. For a swaying, double-sided material.
 */
export function kelp(height: number, rand: Rand, root: Tone = '#0f3f38', crown: Tone = '#8fae3c'): BufferGeometry {
  const position: number[] = []
  const index: number[] = []
  const strip = (points: { x: number; y: number; z: number; w: number; dx: number; dy?: number; dz: number }[]) => {
    const start = position.length / 3
    points.forEach((p, i) => {
      const dy = (p.dy ?? 0) * p.w
      position.push(p.x - p.dx * p.w, p.y - dy, p.z - p.dz * p.w, p.x + p.dx * p.w, p.y + dy, p.z + p.dz * p.w)
      if (i > 0) {
        const k = start + (i - 1) * 2
        index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
      }
    })
  }
  const stalk = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8
    return { x: Math.sin(t * 5) * 0.07, y: t * height, z: 0, w: 0.045 * (1 - t * 0.7), dx: 1, dz: 0 }
  })
  strip(stalk)
  const blades = Math.round(height * 4.2)
  for (let i = 0; i < blades; i++) {
    const t = 0.08 + (i / blades) * 0.9
    const side = i % 2 ? 1 : -1
    const yaw = (rand() - 0.5) * 1.5
    const length = (0.55 + rand() * 0.45) * (1 - t * 0.35)
    const from = { x: Math.sin(t * 5) * 0.07, y: t * height }
    strip(
      Array.from({ length: 6 }, (_, k) => {
        const s = k / 5
        const along = s * length
        const out = Math.cos(yaw) * side * along * 0.8
        const w = 0.1 * Math.sin(Math.PI * Math.min(1, 0.12 + s * 0.88)) * (1 - 0.2 * s)
        const ruffle = Math.sin(s * 9 + i) * 0.03
        // Blades arch up and over, broad side to the camera.
        return { x: from.x + out, y: from.y + along * 0.75 - s * s * length * 0.35, z: Math.sin(yaw) * along * 0.6 + ruffle, w, dx: -0.55 * side * (1 - s), dy: 0.85, dz: 0.3 }
      }).map((p, k) => ({ ...p, y: p.y + (k % 2 ? 0.012 : 0) })),
    )
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  const a = new Color(root)
  const b = new Color(crown)
  return paint(geometry, (p, _n, out) => out.copy(a).lerp(b, Math.min(1, Math.max(0, p.y / height) * 0.8 + Math.min(0.35, Math.abs(p.x) * 0.45))))
}

/** A tuft of seagrass: thin curved blades from one root. */
export function seagrass(height: number, rand: Rand, root: Tone = '#12493c', tip: Tone = '#7cc06a'): BufferGeometry {
  const position: number[] = []
  const index: number[] = []
  const blades = 11
  for (let b = 0; b < blades; b++) {
    const a = rand() * Math.PI * 2
    const h = height * (0.5 + rand() * 0.5)
    const lean = 0.12 + rand() * 0.35
    const x0 = Math.cos(a) * 0.07
    const z0 = Math.sin(a) * 0.07
    const start = position.length / 3
    for (let k = 0; k <= 4; k++) {
      const t = k / 4
      const w = 0.026 * (1 - t * 0.9)
      const out = lean * t * t * h
      position.push(x0 + Math.cos(a) * out - w, t * h, z0 + Math.sin(a) * out, x0 + Math.cos(a) * out + w, t * h, z0 + Math.sin(a) * out)
      if (k > 0) {
        const q = start + (k - 1) * 2
        index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return shade(geometry, root, tip, 0, height)
}

/** A little fish swimming toward -x, about one unit long. */
export function fish(back: Tone, belly: Tone): BufferGeometry {
  const body = new SphereGeometry(0.3, 14, 9)
  body.scale(1.15, 0.62, 0.32)
  const position = body.getAttribute('position')
  // Drawn out to a narrow tail.
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    if (x > 0) {
      const k = 1 - (x / 0.345) * 0.62
      position.setXYZ(i, x * 1.35, position.getY(i) * k, position.getZ(i) * k)
    }
  }
  const a = new Color(back)
  const b = new Color(belly)
  paint(body, (p, _n, out) => {
    out.copy(b).lerp(a, Math.max(0, Math.min(1, p.y * 5 + 0.45)))
    if (p.x < -0.2 && p.x > -0.3 && Math.abs(p.y - 0.035) < 0.05 && Math.abs(p.z) > 0.02) out.set('#0b1720')
  })
  const fin = (points: number[]) => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
    g.setIndex([0, 1, 2, 0, 2, 1])
    g.computeVertexNormals()
    return paint(g, (_p, _n, out) => out.copy(a).multiplyScalar(1.15))
  }
  return join([body, fin([0.36, 0, 0, 0.66, 0.2, 0, 0.58, 0, 0]), fin([0.36, 0, 0, 0.58, 0, 0, 0.66, -0.2, 0]), fin([-0.1, 0.16, 0, 0.16, 0.3, 0, 0.22, 0.1, 0])])
}

/** A jelly's bell (middle at y = 0, rim just below) with a scalloped skirt. */
export function jellyBell(radius: number, color: Tone, rimColor: Tone): BufferGeometry {
  const profile: Vector2[] = []
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 0.56
    profile.push(new Vector2(Math.sin(a) * radius * (1 + 0.08 * Math.max(0, a - 1.2)), Math.cos(a) * radius * 0.92))
  }
  const bell = new LatheGeometry(profile, 32)
  const position = bell.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    const z = position.getZ(i)
    const y = position.getY(i)
    const low = Math.max(0, 1 - y / (radius * 0.5))
    const k = 1 + 0.05 * low * Math.cos(Math.atan2(z, x) * 10)
    position.setXYZ(i, x * k, y + low * 0.03 * Math.cos(Math.atan2(z, x) * 10), z * k)
  }
  bell.computeVertexNormals()
  return shade(bell, rimColor, color, -0.05, radius * 0.75)
}

/** A jelly's arms, hanging from y = 0: frilled ribbons in the middle and fine threads at the rim. */
export function jellyArms(radius: number, length: number, rand: Rand): BufferGeometry {
  const parts: BufferGeometry[] = []
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4
    const h = length * (0.65 + rand() * 0.25)
    const g = new PlaneGeometry(radius * 0.3, h, 2, 8)
    const p = g.getAttribute('position')
    for (let k = 0; k < p.count; k++) {
      const t = (h / 2 - p.getY(k)) / h
      p.setX(k, p.getX(k) * (1 - 0.6 * t) + Math.sin(t * 14 + i) * 0.02)
      p.setZ(k, Math.cos(t * 16) * 0.025 * Math.sign(p.getX(k)))
    }
    g.translate(0, -h / 2, 0)
    g.rotateY(a)
    g.translate(Math.cos(a) * radius * 0.25, 0, Math.sin(a) * radius * 0.25)
    parts.push(g)
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const h = length * (0.7 + rand() * 0.45)
    const g = new PlaneGeometry(0.018, h, 1, 8)
    g.translate(0, -h / 2, 0)
    g.translate(Math.cos(a) * radius * 0.9, 0, Math.sin(a) * radius * 0.9)
    parts.push(g)
  }
  const merged = join(parts)
  merged.computeVertexNormals()
  return merged
}

/** A scallop shell half, ribs fanning from the hinge at z = -depth/2, bowl opening upward. */
export function scallop(width: number, rand: Rand, color: Tone, flip = false): BufferGeometry {
  const g = new SphereGeometry(width / 2, 40, 9, 0, Math.PI * 2, 0, Math.PI / 2)
  g.scale(1, flip ? 0.42 : 0.5, 0.8)
  if (!flip) g.rotateX(Math.PI)
  const p = g.getAttribute('position')
  const rib = (x: number, z: number) => Math.cos(Math.atan2(x, z + width * 0.42) * 15)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const z = p.getZ(i)
    const k = 1 + 0.05 * rib(x, z) * Math.min(1, Math.hypot(x, z + width * 0.4) / width)
    p.setXYZ(i, x * k, p.getY(i) * k, z * k)
  }
  g.computeVertexNormals()
  const base = new Color(color)
  const pale = base.clone().lerp(new Color('#fff4ff'), 0.6)
  const jitter = rand() * 0.06
  return paint(g, (v, _n, out) => {
    const far = Math.min(1, Math.hypot(v.x, v.z + width * 0.4) / (width * 0.85))
    out.copy(base).lerp(pale, (rib(v.x, v.z) * 0.5 + 0.5) * 0.45 + jitter).multiplyScalar(0.72 + 0.35 * far)
  })
}

/** A soft tube along points, for stalks, pipes and rims. */
export function tube(points: [number, number, number][], radius: number, color: Tone, segments = 14): BufferGeometry {
  const g = new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), segments, radius, 7)
  const base = new Color(color)
  return paint(g, (_p, n, out) => out.copy(base).multiplyScalar(0.75 + 0.25 * n.y))
}

export interface Placement {
  x: number
  y?: number
  z: number
  scale?: number
  /** Turned about its own upright. */
  turn?: number
  /** Tipped over to one side. */
  tip?: number
  tone?: Tone
  /** Taller or squatter. */
  stretch?: number
}

/**
 * Many copies of one shape in one draw. With `repeat`, a second set sits that far to the right (or
 * up, for `along: 'y'`), so a strip can slide by its own length and start again without a seam.
 */
export function scatter(geometry: BufferGeometry, material: Material, places: Placement[], { repeat = 0, along = 'x' as 'x' | 'y' } = {}): InstancedMesh {
  const copies = repeat ? 2 : 1
  const mesh = new InstancedMesh(geometry, material, places.length * copies)
  const at = new Object3D()
  const tone = new Color()
  const toned = places.some((p) => p.tone)
  for (let c = 0; c < copies; c++) {
    places.forEach((p, i) => {
      const s = p.scale ?? 1
      at.position.set(p.x + (along === 'x' ? c * repeat : 0), (p.y ?? 0) + (along === 'y' ? c * repeat : 0), p.z)
      at.rotation.set(0, p.turn ?? 0, p.tip ?? 0, 'ZYX')
      at.scale.set(s, s * (p.stretch ?? 1), s)
      at.updateMatrix()
      mesh.setMatrixAt(c * places.length + i, at.matrix)
      if (toned) mesh.setColorAt(c * places.length + i, tone.set(p.tone ?? '#ffffff'))
    })
  }
  mesh.instanceMatrix.needsUpdate = true
  mesh.frustumCulled = false
  return mesh
}

/** Where a strip `repeat` long sits after the world has slid `distance`: always between 0 and -repeat. */
export const wrapped = (distance: number, repeat: number) => -(((distance % repeat) + repeat) % repeat)

/**
 * Sand with soft dunes, `repeat` wide and doubled, so it can slide by `repeat` without a seam. Runs
 * from `back` (behind the play field) to `front` (past the camera). `tiles` is texture repeats across.
 */
export function sandBed(repeat: number, back: number, front: number, tiles: number, lift = 0.12): BufferGeometry {
  const g = new PlaneGeometry(repeat * 2, front - back, 96, 18)
  g.rotateX(-Math.PI / 2)
  g.translate(repeat / 2, 0, (front + back) / 2)
  const p = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const z = p.getZ(i)
    const a = (x / repeat) * Math.PI * 2
    // Flat where play happens, rolling behind it.
    const far = Math.min(1, Math.max(0, (-z - 1.2) / 3))
    p.setY(i, (Math.sin(a * 2 + z * 0.5) * 0.6 + Math.sin(a * 5 + 1 - z * 0.3) * 0.4) * lift * (0.35 + 2.2 * far))
    uv.setXY(i, (x / repeat) * tiles, (z / repeat) * tiles)
  }
  g.computeVertexNormals()
  return g
}

/**
 * A sea snail facing -x, standing on y = 0: a soft foot, a head with bright eyes on stalks, and a
 * banded shell wound into a spiral.
 */
export function snail(bandA: Tone, bandB: Tone): BufferGeometry {
  const parts: BufferGeometry[] = []
  const skin = new Color('#d99a5e')
  const under = new Color('#8a5434')
  const ball = (r: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, tone: (p: Vector3, n: Vector3, out: Color) => void) => {
    const g = new SphereGeometry(r, 16, 11)
    g.scale(sx, sy, sz)
    parts.push(paint(g.translate(x, y, z), tone))
  }
  const flesh = (p: Vector3, _n: Vector3, out: Color) => out.copy(under).lerp(skin, Math.min(1, p.y * 5))
  ball(0.2, 0.02, 0.09, 0, 2.1, 0.55, 0.95, flesh)
  ball(0.15, -0.34, 0.2, 0, 1, 1.05, 0.95, flesh)
  for (const z of [-0.08, 0.08]) {
    parts.push(tube([[-0.36, 0.28, z], [-0.4, 0.4, z * 1.2], [-0.42, 0.47, z * 1.4]], 0.026, skin, 5))
    const eye = new SphereGeometry(0.068, 12, 9)
    parts.push(paint(eye.translate(-0.43, 0.5, z * 1.45), (p, _n, out) => out.set(Math.hypot(p.x + 0.49, p.y - 0.505, (p.z - z * 1.45) * 0.9) < 0.042 ? '#16121f' : '#fffdf6')))
  }
  // The shell: a tube that shrinks as it winds in.
  const rings = 64
  const around = 12
  const position: number[] = []
  const tones: number[] = []
  const index: number[] = []
  const a = new Color(bandA).multiplyScalar(0.8)
  const b = new Color(bandB).multiplyScalar(0.72)
  const c = new Color()
  for (let i = 0; i <= rings; i++) {
    const t = i / rings
    const turn = -0.5 - t * Math.PI * 5
    const out = 0.185 * (1 - t) ** 1.25
    const thick = 0.02 + 0.155 * (1 - t) ** 1.15
    const cx = Math.cos(turn) * out
    const cy = Math.sin(turn) * out
    for (let j = 0; j < around; j++) {
      const w = (j / around) * Math.PI * 2
      const r = Math.cos(w) * thick
      position.push(0.1 + cx + Math.cos(turn) * r, 0.36 + cy + Math.sin(turn) * r, Math.sin(w) * thick * 1.15 + t * 0.09)
      c.copy(Math.sin(t * 62) > 0 ? a : b).multiplyScalar(0.72 + 0.28 * Math.max(0, Math.cos(w)))
      tones.push(c.r, c.g, c.b)
      if (i > 0) {
        const k = i * around
        const n = (j + 1) % around
        index.push(k - around + j, k + j, k - around + n, k + j, k + n, k - around + n)
      }
    }
  }
  const shell = new BufferGeometry()
  shell.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  shell.setAttribute('color', new BufferAttribute(new Float32Array(tones), 3))
  shell.setIndex(index)
  shell.computeVertexNormals()
  parts.push(shell)
  return join(parts)
}
