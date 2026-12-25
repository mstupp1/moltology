/**
 * The homepage shells: a crab and a lobster modelled in code, so there is nothing to download.
 * Each is one mesh of plates, claws and legs, and a sampler scatters points over them for the
 * static that calcifies into one and later swarms into the other.
 *
 * Pure and deterministic, so it can be unit tested. Model space: x runs head (left) to tail
 * (right), y points up, z points toward the viewer.
 */

/** Floats per vertex: position 3, normal 3, order, along, rim, open (occlusion), flex, material. */
export const VERTEX_FLOATS = 12
/** Floats per sampled point: position 3, normal 3, order, along, rim, flex, seed 2. */
export const POINT_FLOATS = 12

/** Material ids, read by the shell shader. */
export const MATERIAL = { shell: 0, soft: 1, eye: 2 } as const

export interface ShellMesh {
  vertices: Float32Array
  indices: Uint16Array
  vertexCount: number
}

/** Small seeded PRNG, so tests and every browser build the same shell. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function smooth(x: number): number {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

type Vec = [number, number, number]
const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vec): Vec => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

/** Piecewise-smooth lookup through [x, value] stops. */
function curve(stops: readonly (readonly [number, number])[], x: number): number {
  if (x <= stops[0][0]) return stops[0][1]
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) {
      const [x0, v0] = stops[i - 1]
      const [x1, v1] = stops[i]
      return mix(v0, v1, smooth((x - x0) / (x1 - x0)))
    }
  }
  return stops[stops.length - 1][1]
}

function bezier(p: readonly [Vec, Vec, Vec, Vec], s: number): Vec {
  const m = 1 - s
  const k = [m * m * m, 3 * m * m * s, 3 * m * s * s, s * s * s]
  return [0, 1, 2].map((a) => k[0] * p[0][a] + k[1] * p[1][a] + k[2] * p[2][a] + k[3] * p[3][a]) as Vec
}

/* ── The spine: a gently arched back that curls down into the tail ───── */

const BODY_LENGTH = 1.72
const SPINE_STEPS = 96
const spineX: number[] = [0]
const spineY: number[] = [0]
/** Direction of travel along the body, in radians above the x axis. */
const spineAngle = (u: number) =>
  curve([[0, 0.2], [0.4, 0.02], [0.62, -0.42], [0.82, -0.98], [1, -1.3]], u)
for (let i = 1; i <= SPINE_STEPS; i++) {
  const a = spineAngle((i - 0.5) / SPINE_STEPS)
  spineX.push(spineX[i - 1] + (Math.cos(a) * BODY_LENGTH) / SPINE_STEPS)
  spineY.push(spineY[i - 1] + (Math.sin(a) * BODY_LENGTH) / SPINE_STEPS)
}

function spine(u: number): { p: Vec; t: Vec; n: Vec } {
  const f = Math.min(1, Math.max(0, u)) * SPINE_STEPS
  const i = Math.min(SPINE_STEPS - 1, Math.floor(f))
  const a = spineAngle(u)
  return {
    p: [mix(spineX[i], spineX[i + 1], f - i), mix(spineY[i], spineY[i + 1], f - i), 0],
    t: [Math.cos(a), Math.sin(a), 0],
    n: [-Math.sin(a), Math.cos(a), 0],
  }
}

const halfWidth = (u: number) =>
  curve([[0, 0.1], [0.07, 0.17], [0.2, 0.245], [0.36, 0.262], [0.44, 0.24], [0.7, 0.2], [0.94, 0.125], [1, 0.11]], u)
const backHeight = (u: number) => halfWidth(u) * curve([[0, 0.9], [0.2, 1.02], [0.42, 0.92], [1, 0.72]], u)

/** Plate boundaries along the body: one long carapace, then six tapering tail segments. */
export const PLATE_EDGES = [0.02, 0.43, 0.535, 0.635, 0.73, 0.82, 0.9, 0.97] as const

/* ── Mesh building ───────────────────────────────────────────────────── */

interface Attributes {
  order: number
  along: number
  rim?: number
  open?: number
  flex?: number
  mat?: number
}

class Builder {
  verts: number[] = []
  index: number[] = []

  vertex(p: Vec, a: Attributes): void {
    this.verts.push(p[0], p[1], p[2], 0, 0, 0, a.order, a.along, a.rim ?? 0, a.open ?? 1, a.flex ?? 0, a.mat ?? MATERIAL.shell)
  }

  /** A grid of rows x cols vertices, wrapped across the columns when `closed`. */
  grid(rows: number, cols: number, closed: boolean, at: (r: number, c: number) => [Vec, Attributes]): void {
    const base = this.verts.length / VERTEX_FLOATS
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) this.vertex(...at(r, c))
    const spans = closed ? cols : cols - 1
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < spans; c++) {
        const a = base + r * cols + c
        const b = base + r * cols + ((c + 1) % cols)
        this.index.push(a, a + cols, b, b, a + cols, b + cols)
      }
    }
  }

  /** A closed tube along a path. `radius` gives [sideways, up] half-widths at each step. */
  tube(
    path: (s: number) => Vec,
    radius: (s: number) => [number, number],
    up: Vec,
    rows: number,
    cols: number,
    attributes: (s: number, sideways: number) => Attributes,
  ): void {
    const frames = Array.from({ length: rows }, (_, r) => {
      const s = r / (rows - 1)
      const p = path(s)
      const t = unit(add(path(Math.min(1, s + 0.01)), path(Math.max(0, s - 0.01)), -1))
      const side = unit(cross(t, up))
      return { s, p, side, lift: cross(side, t), r: radius(s) }
    })
    this.grid(rows, cols, true, (r, c) => {
      const f = frames[r]
      const a = (c / cols) * Math.PI * 2
      const p = add(add(f.p, f.side, Math.cos(a) * f.r[0]), f.lift, Math.sin(a) * f.r[1])
      return [p, attributes(f.s, Math.cos(a))]
    })
  }

  finish(): ShellMesh {
    const v = Float32Array.from(this.verts)
    const F = VERTEX_FLOATS
    // Smooth normals: each vertex averages the triangles around it, weighted by their area.
    for (let i = 0; i < this.index.length; i += 3) {
      const [a, b, c] = [this.index[i] * F, this.index[i + 1] * F, this.index[i + 2] * F]
      const n = cross(
        [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]],
        [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]],
      )
      for (const at of [a, b, c]) for (let k = 0; k < 3; k++) v[at + 3 + k] += n[k]
    }
    for (let i = 0; i < v.length; i += F) {
      const n = unit([v[i + 3], v[i + 4], v[i + 5]])
      v.set(n, i + 3)
    }
    return { vertices: v, indices: Uint16Array.from(this.index), vertexCount: v.length / F }
  }
}

/** One plate: open below, tucked under the plate in front, with a rolled trailing edge. */
function plate(b: Builder, index: number): void {
  const carapace = index === 0
  const from = PLATE_EDGES[index] - (carapace ? 0 : 0.022)
  const to = PLATE_EDGES[index + 1] + 0.014
  const rows = carapace ? 40 : 14
  const cols = 45
  const wrap = carapace ? 0.62 : 0.3
  b.grid(rows, cols, false, (r, c) => {
    // The last two rows roll the edge under, which gives the plate its thickness.
    const roll = Math.max(0, r - (rows - 3))
    const f = Math.min(1, r / (rows - 3))
    const u = mix(from, to, f) - roll * 0.004
    const { p, t, n } = spine(u)
    const across = c / (cols - 1)
    const v = -wrap + across * (Math.PI + wrap * 2)
    const low = Math.abs(across * 2 - 1)
    let k = (carapace ? 1 : mix(0.9, 1, smooth(f / 0.3))) * (1 + 0.055 * f ** 3) - roll * 0.03
    let slide = 0
    let groove = 0
    if (carapace) {
      // The cervical groove curves back over the shoulders; a faint keel runs down the back.
      const line = 0.6 - 0.22 * low ** 1.5
      groove = Math.exp(-(((f - line) / 0.028) ** 2)) * (0.45 + 0.55 * low)
      k *= 1 - 0.055 * groove + 0.03 * Math.exp(-((low / 0.07) ** 2)) * smooth(f * 4)
      // The rostrum: the front edge draws out to a point between the eyes.
      slide = -0.2 * Math.exp(-((low / 0.13) ** 2)) * (1 - smooth(f / 0.2))
    } else {
      groove = Math.exp(-(((f - 0.36) / 0.07) ** 2)) * 0.6
      k *= 1 - 0.025 * groove
    }
    const w = halfWidth(u) * k
    const h = backHeight(u) * k
    let q = add(add(p, n, Math.sin(v) * h), [0, 0, 1], Math.cos(v) * w)
    if (!carapace) {
      // Side lobes: each tail plate hangs to a backswept point.
      const hang = smooth((low - 0.72) / 0.28)
      const lobe = Math.sin(Math.PI * Math.min(1, 0.12 + f * 0.8)) * 0.085 * (1 - index * 0.06)
      q = add(add(q, n, -hang * lobe), t, hang * 0.035)
    }
    q = add(q, t, slide)
    const seam = carapace ? 1 : mix(0.25, 1, smooth((f - 0.1) / 0.3))
    const edge = Math.max(smooth((f - 0.9) / 0.1), 0.8 * smooth((low - 0.94) / 0.06), carapace ? smooth((0.05 - f) / 0.05) : 0)
    return [
      q,
      {
        order: 0.03 + u * 0.86 + 0.03 * low,
        along: u,
        rim: edge,
        open: seam * (1 - 0.5 * groove) * (1 - 0.55 * smooth((low - 0.6) / 0.4)) * (roll ? 0.4 : 1),
      },
    ]
  })
}

function claw(b: Builder, side: 1 | -1, size: number): void {
  const z = (v: number) => v * side
  const start = spine(0.14)
  const S: Vec = add(add(start.p, start.n, -0.12), [0, 0, z(0.15)])
  const elbow: Vec = add(S, [-0.27, -0.13, z(0.25)])
  const wrist: Vec = add(elbow, [-0.24, 0.05, z(0.05)])
  const palm: Vec = add(wrist, [-0.36 * size, 0.1, z(-0.05)])
  const flex = (p: number) => 0.1 + 0.42 * p
  const attributes = (o0: number, o1: number, f0: number, f1: number, knuckle = 0) => (s: number, sideways: number): Attributes => ({
    order: mix(o0, o1, s),
    along: 0.02,
    rim: Math.max(smooth((Math.abs(sideways) - 0.86) / 0.14) * 0.35, knuckle * smooth((s - 0.86) / 0.14)),
    open: mix(0.45, 1, smooth(Math.min(s, 1 - s) / 0.16)),
    flex: flex(mix(f0, f1, s)),
  })
  const segment = (from: Vec, to: Vec, r0: number, r1: number, bulge: number): [(s: number) => Vec, (s: number) => [number, number]] => [
    (s) => [mix(from[0], to[0], s), mix(from[1], to[1], s) + 0.02 * Math.sin(Math.PI * s), mix(from[2], to[2], s)],
    (s) => {
      const r = (mix(r0, r1, s) + bulge * Math.sin(Math.PI * s)) * Math.sqrt(smooth(Math.min(s, 1 - s) / 0.09 + 0.12))
      return [r, r * 0.92]
    },
  ]
  const up: Vec = [0, 1, 0]
  b.tube(...segment(S, elbow, 0.05, 0.075, 0.004), up, 12, 14, attributes(0.08, 0.16, 0, 0.3, 0.8))
  b.tube(...segment(elbow, wrist, 0.07, 0.085, 0.018), up, 12, 16, attributes(0.16, 0.22, 0.3, 0.5, 0.8))

  // The palm swells, then runs straight on into the fixed finger. The moving finger meets its tip.
  const tip = add(palm, [-0.34 * size, 0.07, z(-0.09)])
  const ahead = add(wrist, [-0.14 * size, 0.05, z(0.0)])
  const outer: [Vec, Vec, Vec, Vec] = [wrist, ahead, add(palm, [-0.12 * size, 0.03, z(0.17 * size)]), tip]
  b.tube(
    (s) => bezier(outer, s),
    (s) => {
      const body = curve([[0, 0.055], [0.1, 0.095], [0.36, 0.158], [0.55, 0.115], [0.66, 0.062], [0.88, 0.036], [1, 0.004]], s) * size
      const teeth = s > 0.62 ? 1 + 0.09 * Math.sin(s * 95) : 1
      return [body * teeth, body * curve([[0, 0.95], [0.36, 0.62], [0.7, 0.85], [1, 1]], s)]
    },
    up,
    40,
    22,
    attributes(0.22, 0.38, 0.5, 1),
  )
  const hinge = add(palm, [0.1 * size, -0.01, z(-0.07 * size)])
  const inner: [Vec, Vec, Vec, Vec] = [
    hinge,
    add(hinge, [-0.12 * size, 0.05, z(-0.13 * size)]),
    add(tip, [0.16 * size, 0.02, z(-0.13 * size)]),
    add(tip, [0.01, 0.012, z(-0.03)]),
  ]
  b.tube(
    (s) => bezier(inner, s),
    (s) => {
      const r = curve([[0, 0.03], [0.14, 0.06], [0.45, 0.05], [0.85, 0.03], [1, 0.004]], s) * size
      return [r * (s > 0.25 ? 1 + 0.09 * Math.sin(s * 70) : 1), r * 0.9]
    },
    up,
    26,
    14,
    attributes(0.3, 0.4, 0.78, 1.05),
  )
}

/** The lobster, centred and scaled so its body and claws span about 2 units. */
export function buildLobsterMesh(): ShellMesh {
  const b = new Builder()
  for (let i = 0; i < PLATE_EDGES.length - 1; i++) plate(b, i)

  // The softer body under the plates closes off the underside.
  b.tube(
    (s) => {
      const { p, n } = spine(0.05 + s * 0.92)
      return add(p, n, -0.02)
    },
    (s) => {
      const u = 0.05 + s * 0.92
      const end = Math.sqrt(smooth(Math.min(s, 1 - s) / 0.06 + 0.05))
      const rings = 1 + 0.03 * Math.sin(u * 62)
      return [halfWidth(u) * 0.84 * end * rings, backHeight(u) * 0.7 * end * rings]
    },
    [0, 1, 0],
    56,
    20,
    (s) => ({ order: 0.04 + s * 0.84, along: 0.05 + s * 0.92, open: 0.45, mat: MATERIAL.soft }),
  )

  for (const side of [1, -1] as const) {
    claw(b, side, side === 1 ? 1.08 : 0.94)

    // Eyes on short stalks, either side of the rostrum.
    const head = spine(0.045)
    const socket = add(add(head.p, head.n, 0.05), [-0.01, 0, 0.075 * side])
    const eye = add(socket, [-0.07, 0.03, 0.045 * side])
    b.tube((s) => add(socket, add(eye, socket, -1), s), () => [0.03, 0.03], [0, 1, 0], 4, 10, () => ({ order: 0.02, along: 0.02, open: 0.7 }))
    b.tube(
      (s) => add(eye, [-0.042 * -Math.cos(Math.PI * s), 0, 0]),
      (s) => [0.043 * Math.sin(Math.PI * s) + 1e-4, 0.043 * Math.sin(Math.PI * s) + 1e-4],
      [0, 1, 0],
      12,
      16,
      () => ({ order: 0.02, along: 0.02, mat: MATERIAL.eye }),
    )

    // Long antennae: forward, then in a sweep up and back over the body. Two short ones between.
    const root = add(add(head.p, head.n, 0.02), [-0.04, 0, 0.09 * side])
    const sweep: [Vec, Vec, Vec, Vec] = [
      root,
      add(root, [-0.66, 0.2, 0.18 * side]),
      add(root, [-0.34, 0.98, 0.4 * side]),
      add(root, [1.42, 0.78, 0.62 * side]),
    ]
    b.tube(
      (s) => bezier(sweep, s),
      (s) => {
        const r = curve([[0, 0.03], [0.05, 0.026], [0.09, 0.013], [0.5, 0.0085], [1, 0.003]], s)
        return [r, r]
      },
      [0, 0, 1],
      72,
      7,
      (s) => ({ order: 0.04 + s * 0.66, along: 0.02 + s * 0.3, rim: 0.5, flex: 0.08 + s * s * 1.5 }),
    )
    for (const spread of [0.05, 0.16]) {
      const short: [Vec, Vec, Vec, Vec] = [
        add(root, [0, 0.02, -0.045 * side]),
        add(root, [-0.16, 0.08, spread * 0.4 * side]),
        add(root, [-0.32, 0.18, spread * side]),
        add(root, [-0.4, 0.36 - spread, spread * 1.5 * side]),
      ]
      b.tube((s) => bezier(short, s), (s) => [0.01 - 0.008 * s, 0.01 - 0.008 * s], [0, 0, 1], 18, 6, (s) => ({ order: 0.05 + s * 0.12, along: 0.02, rim: 0.4, flex: 0.1 + s * 0.6 }))
    }

    // Four walking legs, hanging loose and trailing.
    for (let k = 0; k < 4; k++) {
      const u = 0.17 + k * 0.066
      const at = spine(u)
      const hip = add(add(at.p, at.n, -0.13), [0, 0, 0.16 * side])
      const reach = 1 - k * 0.07
      const knee = add(hip, [-0.05 + k * 0.05, 0.03, 0.27 * reach * side])
      const foot = add(knee, [0.1 + k * 0.045, -0.4 * reach, 0.06 * side])
      const leg: [Vec, Vec, Vec, Vec] = [hip, add(knee, [-0.02, 0.05, -0.04 * side]), add(knee, [0.02, -0.03, 0.07 * side]), foot]
      b.tube(
        (s) => bezier(leg, s),
        (s) => {
          const joint = Math.exp(-(((s - 0.42) / 0.05) ** 2)) * 0.007 + Math.exp(-(((s - 0.74) / 0.04) ** 2)) * 0.005
          const r = curve([[0, 0.032], [0.4, 0.023], [0.75, 0.015], [1, 0.003]], s) + joint
          return [r, r]
        },
        [1, 0, 0],
        26,
        9,
        (s) => ({ order: 0.14 + k * 0.05 + s * 0.12, along: u, rim: 0.3 * s, open: mix(0.4, 0.95, smooth(s * 2)), flex: 0.05 + s * s * 0.55 }),
      )
    }
  }

  // The tail fan: a middle blade and two overlapping pairs.
  const tail = spine(0.965)
  for (const [i, angle] of [0, 0.5, -0.5, 1, -1].entries()) {
    const layer = Math.abs(angle)
    const length = i === 0 ? 0.33 : 0.38 - layer * 0.03
    const ca = Math.cos(angle * 0.92)
    const sa = Math.sin(angle * 0.92)
    b.tube(
      (s) => {
        const d = s * length
        const base = add(add(tail.p, tail.n, 0.02 - layer * 0.018), [0, 0, 1], angle * 0.05)
        return add(add(add(base, tail.t, d * ca), [0, 0, 1], d * sa), tail.n, 0.16 * s * s * (0.5 + 0.35 * layer))
      },
      (s) => [curve([[0, 0.035], [0.3, 0.075], [0.72, 0.116], [0.93, 0.092], [1, 0.03]], s), 0.014 * (1 - 0.75 * s) + 0.002],
      tail.n,
      20,
      26,
      (s, sideways) => ({
        order: 0.86 + s * 0.13,
        along: 0.96 + s * 0.04,
        rim: Math.max(smooth((s - 0.86) / 0.14), smooth((Math.abs(sideways) - 0.9) / 0.1) * 0.8, 0.35 * smooth((0.1 - Math.abs(sideways)) / 0.1)),
        open: mix(0.35, 1, smooth(s / 0.4)),
        flex: 0.1 + s * 0.4,
      }),
    )
  }

  // Centred on the body and claws, not the long antennae.
  const { p: end } = spine(1)
  return centre(b.finish(), (end[0] - 0.83) / 2, (end[1] + 0.26) / 2, 0.82)
}

/* ── The crab ────────────────────────────────────────────────────────── */

/** Edge of the crab's carapace at an angle from straight ahead: wide, toothed in front, narrow behind. */
function carapaceEdge(angle: number): [x: number, z: number] {
  const a = Math.atan2(Math.sin(angle), Math.cos(angle))
  const w = Math.abs(a)
  // Saw teeth along each front side, ending in one long spine at the widest point.
  const saw = w > 0.42 && w < 1.36 ? 0.032 * (1 - Math.abs((((w - 0.42) * 6.4) % 1) * 2 - 1)) : 0
  const spike = 0.13 * Math.exp(-(((w - 1.42) / 0.055) ** 2))
  const brow = w < 0.3 ? 0.022 * Math.cos(w * 42) : 0
  const k = 1 + saw + spike + brow
  const x = -Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.82 * (w < Math.PI / 2 ? 0.37 : 0.43)
  const z = Math.sin(a) * mix(0.66, 0.5, smooth((w - 1.5) / 1.3))
  return [x * k - 0.05, z * k]
}

function crabClaw(b: Builder, side: 1 | -1, size: number): void {
  const at = (x: number, y: number, z: number): Vec => [x, y, z * side]
  const shoulder = at(-0.22, -0.06, 0.4)
  const elbow = at(-0.44, -0.1, 0.76)
  const wrist = at(-0.68, 0, 0.8)
  // The claw is held up and turned in, like a boxer's guard. `inward` is the side that opens.
  const ahead = unit(at(0.12, 0.9, -0.12))
  const inward = unit(cross(cross(ahead, at(-0.12, 0, -1)), ahead))
  const flat = unit(cross(ahead, inward))
  const point = (along: number, across: number): Vec => add(add(wrist, ahead, along * size), inward, across * size)
  const attributes = (o0: number, o1: number, f0: number, f1: number, knuckle = 0) => (s: number, sideways: number): Attributes => ({
    order: mix(o0, o1, s),
    along: 0.03,
    rim: Math.max(smooth((Math.abs(sideways) - 0.86) / 0.14) * 0.3, knuckle * smooth((s - 0.84) / 0.16)),
    open: mix(0.45, 1, smooth(Math.min(s, 1 - s) / 0.16)),
    flex: mix(f0, f1, s),
  })
  for (const [from, to, r0, r1, o, f] of [
    [shoulder, elbow, 0.075, 0.1, 0.24, 0],
    [elbow, wrist, 0.098, 0.108, 0.34, 0.18],
  ] as const) {
    b.tube(
      (s) => [mix(from[0], to[0], s), mix(from[1], to[1], s) + 0.03 * Math.sin(Math.PI * s), mix(from[2], to[2], s)],
      (s) => {
        const k = (mix(r0, r1, s) + 0.012 * Math.sin(Math.PI * s)) * Math.sqrt(smooth(Math.min(s, 1 - s) / 0.1 + 0.12))
        return [k, k * 0.9]
      },
      [0, 1, 0],
      12,
      16,
      attributes(o, o + 0.1, f, f + 0.18, 0.8),
    )
  }
  const outer: [Vec, Vec, Vec, Vec] = [point(0, 0), point(0.26, -0.1), point(0.56, -0.12), point(0.8, 0.13)]
  b.tube(
    (s) => bezier(outer, s),
    (s) => {
      const body = curve([[0, 0.06], [0.1, 0.11], [0.36, 0.182], [0.56, 0.12], [0.66, 0.07], [0.88, 0.042], [1, 0.004]], s) * size
      return [body * (s > 0.62 ? 1 + 0.1 * Math.sin(s * 95) : 1), body * curve([[0, 0.95], [0.36, 0.66], [0.7, 0.85], [1, 1]], s)]
    },
    flat,
    40,
    24,
    attributes(0.44, 0.62, 0.36, 0.7),
  )
  const inner: [Vec, Vec, Vec, Vec] = [point(0.27, 0.11), point(0.46, 0.27), point(0.68, 0.3), point(0.81, 0.17)]
  b.tube(
    (s) => bezier(inner, s),
    (s) => {
      const k = curve([[0, 0.03], [0.14, 0.066], [0.45, 0.056], [0.85, 0.034], [1, 0.004]], s) * size
      return [k * (s > 0.25 ? 1 + 0.1 * Math.sin(s * 70) : 1), k * 0.9]
    },
    flat,
    26,
    14,
    attributes(0.52, 0.64, 0.5, 0.72),
  )
}

/** The crab, facing the same way and at a matching size. */
export function buildCrabMesh(): ShellMesh {
  const b = new Builder()
  const over = 26
  const under = 12
  // One closed shell: out over the back from the crown, around the edge, and in under the belly.
  b.grid(over + under, 120, true, (r, c) => {
    const angle = (c / 120) * Math.PI * 2
    const [ex, ez] = carapaceEdge(angle)
    const below = r >= over
    const d = below ? 1 - ((r - over + 1) / under) * 0.97 : Math.max(0.004, Math.sin((r / (over - 1)) * Math.PI * 0.5))
    // Teeth and spines belong to the edge, so they flatten out toward the crown.
    const [sx, sz] = [-Math.cos(angle) * 0.4 - 0.05, Math.sin(angle) * 0.6]
    const sharp = below ? smooth((d - 0.82) / 0.18) : smooth((d - 0.7) / 0.3)
    const x = mix(sx, ex, sharp) * d - 0.05 * (1 - d)
    const z = mix(sz, ez, sharp) * d
    let y: number
    let groove = 0
    if (below) y = -0.035 - 0.15 * Math.sqrt(Math.max(0, 1 - d * d))
    else {
      // The back swells into the soft-edged regions a real carapace has, with a groove between.
      const bump = (bx: number, bz: number, size: number) => Math.exp(-(((x - bx) ** 2 + (Math.abs(z) - bz) ** 2) / size ** 2))
      groove = Math.exp(-(((Math.hypot((x + 0.02) * 1.25, z * 0.95) - 0.25) / 0.028) ** 2)) * smooth((Math.abs(z) - 0.05) / 0.08)
      y = 0.235 * (1 - d ** 2.5) ** 0.8 + 0.028 * bump(-0.15, 0.09, 0.1) + 0.024 * bump(0.16, 0.07, 0.1) + 0.03 * bump(-0.04, 0.38, 0.13) - 0.022 * groove
    }
    const back = smooth((x + 0.45) / 0.85)
    return [
      [x, y, z],
      {
        order: 0.03 + 0.52 * back + (below ? 0.04 : 0),
        // Kept short of the lobster's tail, so the tail curl leaves the carapace alone.
        along: 0.02 + 0.38 * back,
        rim: smooth((d - 0.93) / 0.07) * (below ? 0.35 : 1),
        open: below ? 0.42 : (1 - 0.55 * groove) * mix(0.8, 1, 1 - smooth((d - 0.9) / 0.1)),
        mat: below && d < 0.86 ? MATERIAL.soft : MATERIAL.shell,
      },
    ]
  })

  for (const side of [1, -1] as const) {
    crabClaw(b, side, side === 1 ? 1.06 : 0.92)

    // Eyes up on stalks at the front edge.
    const socket: Vec = [-0.4, 0.06, 0.135 * side]
    const eye: Vec = [-0.45, 0.135, 0.15 * side]
    b.tube((s) => add(socket, add(eye, socket, -1), s), (s) => [0.052 - 0.012 * s, 0.052 - 0.012 * s], [0, 0, 1], 6, 10, () => ({ order: 0.03, along: 0.02, open: 0.8, rim: 0.2 }))
    b.tube(
      (s) => add(eye, [0, 0.056 * -Math.cos(Math.PI * s) + 0.02, 0]),
      (s) => [0.052 * Math.sin(Math.PI * s) + 1e-4, 0.052 * Math.sin(Math.PI * s) + 1e-4],
      [1, 0, 0],
      12,
      16,
      () => ({ order: 0.03, along: 0.02, mat: MATERIAL.eye }),
    )

    // Four pairs of legs: up and out to a high knee, then down to a point. The last pair are paddles.
    for (let k = 0; k < 4; k++) {
      const paddle = k === 3
      const spread = -0.34 + k * 0.23
      const reach = [0.95, 1, 0.94, 0.8][k]
      const hip: Vec = [-0.12 + k * 0.12, -0.08, (0.5 - k * 0.035) * side]
      const knee = add(hip, [spread * 0.6, 0.2 - k * 0.02, 0.42 * reach * side])
      const shin = add(knee, [spread * 0.35, -0.2, 0.22 * reach * side])
      const foot = paddle ? add(shin, [0.18, 0.05, 0.14 * side]) : add(shin, [spread * 0.12, -0.27 * reach, 0.05 * side])
      const parts: [Vec, Vec, number, number][] = [
        [hip, knee, 0.05, 0.043],
        [knee, shin, 0.04, 0.032],
        [shin, foot, paddle ? 0.034 : 0.03, 0.003],
      ]
      parts.forEach(([from, to, r0, r1], j) => {
        b.tube(
          (s) => [mix(from[0], to[0], s), mix(from[1], to[1], s) + (j === 0 ? 0.03 : 0.012) * Math.sin(Math.PI * s), mix(from[2], to[2], s)],
          (s) => {
            const cap = Math.sqrt(smooth(Math.min(s, j === 2 ? 1 : 1 - s) / 0.1 + 0.15))
            const wide = paddle && j === 2 ? 0.075 * Math.sin(Math.PI * Math.min(1, s * 0.92 + 0.06)) + 0.01 : mix(r0, r1, s) * cap
            return paddle && j === 2 ? [wide, 0.012] : [wide * 0.72, wide]
          },
          paddle && j === 2 ? [0, 1, 0] : [1, 0, 0],
          j === 2 ? 14 : 10,
          10,
          (s, sideways) => ({
            order: 0.36 + k * 0.1 + (j + s) * 0.075,
            along: 0.12 + k * 0.08,
            rim: Math.max(0.7 * smooth((s - 0.84) / 0.16) * (j < 2 ? 1 : 0.4), paddle && j === 2 ? 0.6 * smooth((Math.abs(sideways) - 0.8) / 0.2) : 0),
            open: mix(0.5, 1, smooth((j + s) * 2)),
            flex: 0.03 + ((j + s) / 3) ** 2 * (paddle ? 0.9 : 0.5),
          }),
        )
      })
    }
  }
  return centre(b.finish(), -0.14, 0.05, 0.92)
}

/** Moves a point to the origin and scales the mesh around it. */
function centre(mesh: ShellMesh, cx: number, cy: number, k: number): ShellMesh {
  const v = mesh.vertices
  for (let i = 0; i < v.length; i += VERTEX_FLOATS) {
    v[i] = (v[i] - cx) * k
    v[i + 1] = (v[i + 1] - cy) * k
    v[i + 2] *= k
  }
  return mesh
}

/**
 * Scatters points over the mesh, spread evenly by area but favouring rims, which carry the
 * silhouette. Returns POINT_FLOATS per point, in growing order, with the same seeds for every
 * mesh: point i of one shell can then travel to point i of another, head to head, tail to tail.
 */
export function samplePoints(mesh: ShellMesh, count: number, seed = 7): Float32Array {
  const n = Math.max(0, Math.floor(count))
  const out = new Float32Array(n * POINT_FLOATS)
  if (!n) return out
  const { vertices: v, indices } = mesh
  const F = VERTEX_FLOATS
  const total = new Float32Array(indices.length / 3)
  let sum = 0
  for (let t = 0; t < total.length; t++) {
    const [a, b, c] = [indices[t * 3] * F, indices[t * 3 + 1] * F, indices[t * 3 + 2] * F]
    const area = Math.hypot(
      ...cross([v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]], [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]]),
    )
    // The soft underbody is hidden, so it gets none.
    sum += v[a + 11] === MATERIAL.soft ? 0 : area * (1 + 5 * v[a + 8])
    total[t] = sum
  }
  const rand = mulberry32(seed)
  const points: Float32Array[] = []
  for (let i = 0; i < n; i++) {
    const pick = rand() * sum
    let lo = 0
    let hi = total.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (total[mid] < pick) lo = mid + 1
      else hi = mid
    }
    let r1 = rand()
    let r2 = rand()
    if (r1 + r2 > 1) {
      r1 = 1 - r1
      r2 = 1 - r2
    }
    const [a, b, c] = [indices[lo * 3] * F, indices[lo * 3 + 1] * F, indices[lo * 3 + 2] * F]
    const at = (k: number) => v[a + k] + (v[b + k] - v[a + k]) * r1 + (v[c + k] - v[a + k]) * r2
    const point = new Float32Array(POINT_FLOATS)
    for (let k = 0; k < 9; k++) point[k] = at(k)
    point[9] = at(10)
    points.push(point)
  }
  points.sort((a, b) => a[6] - b[6])
  const seeds = mulberry32(seed + 1)
  points.forEach((point, i) => {
    point[10] = seeds()
    point[11] = seeds()
    out.set(point, i * POINT_FLOATS)
  })
  return out
}
