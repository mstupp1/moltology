/**
 * Part generators shared by every species: limb segments, claws, feet, tail lobes, spikes,
 * antennae, eyes, lids, brows, mouths and belly plates. Each returns geometry in its own local
 * space; the rig places it on a bone.
 */
import { BufferAttribute, BufferGeometry, Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { loft, loftDetail, profile, SHELL_BUMP, spineFrame, superellipse, uprightFrame, type Frame, type Loft, type LoftKey } from './loft'

const Z = new Vector3(0, 0, 1)
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}

/** Give a stock three geometry the same attributes as a loft so parts can merge. */
export function withAo(geo: BufferGeometry, ao = 1): BufferGeometry {
  const count = geo.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) colors.set([ao, 1, SHELL_BUMP], i * 3)
  geo.setAttribute('color', new BufferAttribute(colors, 3))
  if (!geo.getAttribute('uv')) geo.setAttribute('uv', new BufferAttribute(new Float32Array(count * 2), 2))
  return geo
}

/**
 * Say what a part's surface is like: `soft` for the pale membrane at a joint, `bump` for how
 * pebbled the shell is (claws are the roughest).
 */
export function surface(geo: BufferGeometry, o: { soft?: boolean; bump?: number }): BufferGeometry {
  const col = geo.getAttribute('color')
  for (let i = 0; i < col.count; i++) {
    if (o.soft) col.setY(i, 0)
    if (o.bump !== undefined) col.setZ(i, o.bump)
  }
  return geo
}

export function merge(geos: BufferGeometry[]): BufferGeometry {
  if (geos.length === 1) return geos[0]
  const out = mergeGeometries(geos, false)
  if (!out) throw new Error('avatar3d: parts could not be merged')
  return out
}

/** Mirror across the YZ plane, keeping faces pointing outward. */
export function mirrorX(geo: BufferGeometry): BufferGeometry {
  const out = geo.clone()
  for (const name of ['position', 'normal'] as const) {
    const attr = out.getAttribute(name)
    for (let i = 0; i < attr.count; i++) attr.setX(i, -attr.getX(i))
  }
  const index = out.getIndex()
  if (index) {
    for (let i = 0; i < index.count; i += 3) {
      const b = index.getX(i + 1)
      index.setX(i + 1, index.getX(i + 2))
      index.setX(i + 2, b)
    }
  }
  return out
}

export function placed(geo: BufferGeometry, position: Vector3, quaternion = new Quaternion(), scale = new Vector3(1, 1, 1)): BufferGeometry {
  return geo.applyMatrix4(new Matrix4().compose(position, quaternion, scale))
}

/** Quaternion turning +Y onto `dir`. */
export function alongY(dir: Vector3): Quaternion {
  return new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.clone().normalize())
}

function straightFrame(k: LoftKey, out: Frame): void {
  out.o.set(0, -k.d, 0)
  out.u.set(1, 0, 0)
  out.v.set(0, 0, 1)
}

/** A ball that fills the gap at a joint. */
export function jointBall(radius: number): BufferGeometry {
  return surface(withAo(new SphereGeometry(radius, 14, 10), 0.9), { soft: true, bump: 0 })
}

export interface SegmentOptions {
  /** Raised band near the far end. */
  cuff?: boolean
  /** Ends in a point (walking leg tips). */
  pointed?: boolean
  /** Depth as a fraction of width. */
  flat?: number
}

/**
 * One limb segment hanging from its joint down -Y: a tapered, slightly swollen tube whose ends
 * tuck into the joints, darkened toward both ends so joints read without a shadow pass.
 */
export function limbSegment(length: number, r0: number, r1: number, opts: SegmentOptions = {}): BufferGeometry {
  const flat = opts.flat ?? 1
  const keys: LoftKey[] = opts.pointed
    ? [
        { d: -r0 * 0.7, r: 0 },
        { d: 0, r: r0 * 0.95 },
        { d: length * 0.3, r: r0 },
        { d: length * 0.7, r: r1 },
        { d: length * 0.93, r: r1 * 0.45 },
        { d: length, r: 0 },
      ]
    : [
        { d: -r0 * 0.7, r: 0 },
        { d: 0, r: r0 * 0.9 },
        { d: length * 0.28, r: r0 * 1.1 },
        { d: length * 0.58, r: r1 },
        { d: length * 0.7, r: r1 * 0.93 },
        // A single rolled lip, narrowing into the joint membrane underneath.
        ...(opts.cuff ? [
          { d: length * 0.8, r: r1 * 1.13 },
          { d: length * 0.87, r: r1 * 1.18 },
          { d: length * 0.92, r: r1 * 1.11 },
          { d: length * 0.95, r: r1 * 0.91 },
        ] : []),
        { d: length, r: r1 * 0.88 },
        { d: length + r1 * 0.7, r: 0 },
      ]
  for (const k of keys) {
    k.front = flat
    k.back = flat
  }
  return loft({
    keys,
    frame: straightFrame,
    rows: opts.cuff ? 19 : 14,
    radial: r0 < 0.055 ? 12 : 18,
    ao: (k) => 0.76 + 0.24 * smooth(0, length * 0.18, k.d) * (opts.pointed ? 1 : smooth(length * 0.96, length * 0.86, k.d)),
  }).geometry
}

export interface ClawStyle {
  /** Palm width multiplier. */
  bulk: number
  /** Finger length multiplier. */
  reach: number
  /** Thickness front to back, as a fraction of width. */
  depth: number
}

export interface ClawGeometry {
  /** Palm and fixed finger, wrist at the origin, hanging down -Y, opening toward +X. */
  palm: BufferGeometry
  /** Undecorated pincer surface in unit coordinates, for mounting gauntlet fittings. */
  palmSurface: Loft
  /** Smooth geometry underneath a glove, without teeth or shell spines. */
  smooth: { palm: BufferGeometry; finger: BufferGeometry }
  /** Moving finger, in the hinge's local space. */
  finger: BufferGeometry
  hinge: Vector3
  /** Where a held item sits, between the fingers. */
  grip: Vector3
}

/** A unit-length pincer (1 from wrist to tip). Scale it to size on the bone. */
export function claw(style: ClawStyle, bothGloved = false): ClawGeometry {
  const b = style.bulk
  const reach = style.reach
  const palmSpine = spineFrame(
    [
      new Vector3(0, 0.03, 0),
      new Vector3(-0.07 * b, -0.2, 0),
      new Vector3(-0.115 * b, -0.42, 0),
      new Vector3(-0.1 * b, -0.42 - 0.26 * reach, 0),
      new Vector3(-0.03, -0.42 - 0.46 * reach, 0),
      new Vector3(0.07, -0.42 - 0.58 * reach, 0),
    ],
    Z,
  )
  // A pair of shallow furrows sweep from the wrist along each broad face of the palm.
  // Fade them before the pincer's biting edge so the grip and the teeth stay put.
  const furrow = (k: LoftKey, theta: number) => {
    const t = k.d / palmSpine.length
    const x = Math.cos(theta)
    const band = Math.abs(x + 0.18 + 0.24 * t) - 0.26
    return Math.exp(-60 * band * band) * smooth(0.07, 0.24, t) * smooth(0.69, 0.4, t)
  }
  const palmLoft = loft({
    keys: profile(palmSpine.length, [
      [0, 0],
      [0.07, 0.115 * b, { front: style.depth * 1.15, back: style.depth * 1.15 }],
      [0.26, 0.24 * b, { front: style.depth, back: style.depth }],
      [0.44, 0.24 * b, { front: style.depth, back: style.depth }],
      [0.62, 0.15 * b, { front: style.depth * 1.1, back: style.depth * 1.1 }],
      [0.8, 0.085, { front: style.depth * 1.25, back: style.depth * 1.25 }],
      [0.93, 0.045, { front: 0.9, back: 0.9 }],
      [1, 0],
    ]),
    frame: palmSpine.frame,
    rows: 44,
    radial: 44,
    shape: (k, theta) => {
      const [x, z] = superellipse(k, theta)
      return [x, z * (1 - 0.075 * furrow(k, theta))]
    },
    ao: (k, _s, theta) => 0.7 + 0.3 * smooth(0, palmSpine.length * 0.14, k.d) - 0.17 * furrow(k, theta),
  })

  const hinge = new Vector3(0.105 * b, -0.36, 0)
  const fingerSpine = spineFrame(
    [
      new Vector3(-0.02, 0.05, 0),
      new Vector3(0.045, -0.14 * reach, 0),
      new Vector3(0.05, -0.36 * reach, 0),
      new Vector3(-0.03, -0.6 * reach, 0),
    ],
    Z,
  )
  const fingerLoft = loft({
    keys: profile(fingerSpine.length, [
      [0, 0],
      [0.1, 0.1, { front: style.depth * 1.1, back: style.depth * 1.1 }],
      [0.4, 0.1, { front: style.depth * 1.15, back: style.depth * 1.15 }],
      [0.75, 0.06, { front: 0.85, back: 0.85 }],
      [0.93, 0.03, { front: 0.9, back: 0.9 }],
      [1, 0],
    ]),
    frame: fingerSpine.frame,
    rows: 26,
    radial: 24,
    ao: (k) => 0.72 + 0.28 * smooth(0, fingerSpine.length * 0.2, k.d),
  })

  // A glove follows the smooth surfaces. Teeth and shell spines would be
  // hidden inside it and get duplicated on its outer surface by the fitter.
  const glove = {
    palm: surface(palmLoft.geometry, { bump: 1 }),
    finger: surface(fingerLoft.geometry, { bump: 1 }),
  }
  const base = {
    palmSurface: palmLoft,
    smooth: glove,
    hinge,
    grip: new Vector3(0.02, -0.42 - 0.3 * reach, 0),
  }
  if (bothGloved) return { ...base, ...glove }

  // Rounded teeth along the two edges that meet.
  const tooth = (r: number, at: Vector3) => placed(withAo(new SphereGeometry(r, 10, 8), 0.95), at, undefined, new Vector3(1, 1.25, 0.9))
  // Bigger knobs alternate with small ones, shrinking toward the tip.
  const palmTeeth = [0.62, 0.68, 0.74, 0.8, 0.86].map((s, i) => tooth((i % 2 ? 0.02 : 0.033) - i * 0.003, palmLoft.point(s, 0.12)))
  const fingerTeeth = [0.42, 0.53, 0.64, 0.75].map((s, i) => tooth((i % 2 ? 0.017 : 0.027) - i * 0.003, fingerLoft.point(s, Math.PI - 0.12)))
  // Rows of short blunt spines along the back of the claw, as on a real lobster's crusher.
  const knob = (s: number, theta: number, h: number) => {
    const bud = new SphereGeometry(1, 8, 5)
    bud.scale(h * 0.84, h * 1.24, h * 0.8)
    const lean = palmLoft.normal(s, theta).add(new Vector3(0, -0.45, 0))
    return placed(withAo(bud, 0.9), palmLoft.point(s, theta), alongY(lean))
  }
  const spines = [0.18, 0.28, 0.38, 0.48].flatMap((s, i) => [knob(s, Math.PI - 0.35, 0.036 - i * 0.004), knob(s + 0.05, Math.PI + 0.35, 0.032 - i * 0.004)])

  return {
    ...base,
    palm: merge([glove.palm, ...palmTeeth, ...spines.map((g) => surface(g, { bump: 1 }))]),
    finger: merge([glove.finger, ...fingerTeeth]),
  }
}

/** A broad three-toed foot. Origin at the ankle, sole on y = -ankleHeight, toes toward +Z. */
export function foot(width: number, length: number, ankleHeight: number): BufferGeometry {
  // Build up from a flat sole. A low turned edge and a broad knuckle give each toe
  // a distinct profile without projecting half a sphere onto the floor.
  const pad = (rx: number, rz: number, height: number, toe: boolean) => {
    const keys = [
      [0, 0, 0], [0, 0.82, 0], [0.09, 0.97, 0], [0.22, 1, 0],
      [0.48, 0.94, -0.025], [0.8, 0.71, -0.1], [0.96, 0.39, -0.16], [1, 0, -0.2],
    ].map(([y, radius, shift]) => ({
      d: y * height - ankleHeight, r: rx * radius, front: rz / rx, back: rz / rx,
      z: toe ? shift * rz : 0, n: toe ? 2.28 : 2,
    }))
    return loft({
      keys,
      frame: uprightFrame,
      rows: 15,
      radial: 20,
      ao: (k) => 0.62 + (toe ? 0.37 : 0.28) * smooth(0, height * 0.48, k.d + ankleHeight),
    }).geometry
  }
  const toe = (x: number, yaw: number, scale: number) =>
    pad(width * 0.27 * scale, length * 0.5 * scale, ankleHeight * 0.84 * scale, true)
      .translate(0, 0, length * 0.3).rotateY(yaw).translate(x, 0, 0)
  const heel = pad(width * 0.42, length * 0.4, ankleHeight * 1.15, false).translate(0, 0, -length * 0.02)
  return merge([heel, toe(0, 0, 1.08), toe(width * 0.25, 0.3, 0.97), toe(-width * 0.25, -0.3, 0.97)])
}

/** One paddle of a tail fan, pivoting at the origin and reaching down -Y. */
export function tailLobe(length: number, width: number, thickness: number): BufferGeometry {
  return loft({
    keys: [
      { d: -width * 0.2, r: 0 },
      { d: 0, r: width * 0.3, front: 1.1, back: 1.1 },
      { d: length * 0.55, r: width * 0.5, front: thickness, back: thickness },
      { d: length * 0.86, r: width * 0.4, front: thickness, back: thickness },
      { d: length, r: 0, front: thickness, back: thickness },
    ],
    frame: straightFrame,
    rows: 16,
    radial: 32,
    // Fluted rays follow the paddle as it widens. Both sides catch the light in a swim.
    shape: (k, theta) => {
      const [x, z] = superellipse(k, theta)
      const flute = Math.cos(Math.cos(theta) * Math.PI * 3)
      return [x, z * (1 + 0.3 * flute * smooth(0, length * 0.45, k.d))]
    },
    ao: (k, _s, theta) => (0.74 + 0.26 * smooth(0, length * 0.4, k.d)) * (0.86 + 0.14 * Math.cos(Math.cos(theta) * Math.PI * 3)),
  }).geometry
}

/** A rounded spike rising +Y from the origin, flared at the base to blend into a shell. */
export function spike(height: number, radius: number): BufferGeometry {
  return loft({
    keys: [
      { d: radius * 0.5, r: radius * 1.5 },
      { d: -height * 0.12, r: radius * 1.02 },
      { d: -height * 0.5, r: radius * 0.6 },
      { d: -height * 0.9, r: radius * 0.2 },
      { d: -height, r: 0 },
    ],
    frame: straightFrame,
    rows: 12,
    radial: 16,
    ao: (k) => 0.82 + 0.18 * smooth(0, height * 0.35, -k.d),
  }).geometry
}

/** A shell spine grows out of a rolled root and hooks toward the back.
 * Its local +Y follows the shell normal, with -Z toward the rear. */
export function shellSpine(height: number, radius: number): BufferGeometry {
  return loft({
    keys: [
      { d: -radius * 0.72, r: radius * 1.15 },
      { d: 0, r: radius * 1.12 },
      { d: height * 0.13, r: radius * 1.03 },
      { d: height * 0.23, r: radius * 0.82 },
      { d: height * 0.55, r: radius * 0.57, z: -height * 0.08 },
      { d: height * 0.91, r: radius * 0.18, z: -height * 0.27 },
      { d: height, r: 0, z: -height * 0.36 },
    ],
    frame: uprightFrame,
    rows: 13,
    radial: 16,
    shape: (k, theta) => {
      const flute = 1 + 0.09 * Math.cos(3 * theta) * smooth(0, height * 0.4, k.d)
      return [k.r * flute * Math.cos(theta), k.r * flute * Math.sin(theta)]
    },
    ao: (k) => 0.61 + 0.39 * smooth(0, height * 0.45, k.d),
  }).geometry
}

/** A tapering tube along a path: antennae and curled feelers. */
export function taperedTube(points: Vector3[], r0: number, r1: number, rows = 32): BufferGeometry {
  const spine = spineFrame(points)
  return loft({
    keys: profile(spine.length, [
      [0, 0],
      [0.03, r0],
      [0.3, r0 * 0.62 + r1 * 0.38],
      [0.7, r0 * 0.25 + r1 * 0.75],
      [0.97, r1],
      [1, 0],
    ]),
    frame: spine.frame,
    rows,
    radial: Math.max(r0, r1) <= 0.014 ? 8 : 12,
  }).geometry
}

/** Eyeball, facing +Z. The iris is painted by the eye material from the local position. */
export function eyeball(radius: number): BufferGeometry {
  const g = new SphereGeometry(radius, 32, 24)
  g.rotateX(Math.PI / 2)
  return withAo(g)
}

/**
 * Eyelid: the front half of a shell around +Y with a thick rim along its edge, facing +Z.
 * Rotating it about X slides the edge over the eye. The lid only wraps the front of the eye
 * (a little past each corner), so the upper and lower rims meet at the corners instead of
 * crossing behind the eye. `lower` turns it upside down for the bottom lid, still facing front.
 */
export function eyelid(radius: number, lower = false): BufferGeometry {
  // A little past half way round, so the two lids overlap at the corners with no gap.
  const over = 0.14
  const cap = new SphereGeometry(radius * 1.07, 28, 14, -over, Math.PI + 2 * over, 0, Math.PI / 2)
  const rim = new TorusGeometry(radius * 1.07, radius * (lower ? 0.075 : 0.095), 10, 24, Math.PI + 2 * over)
  rim.rotateZ(-over)
  rim.rotateX(Math.PI / 2)
  // The rim is shaded darker, so the lid edge reads as a line against the eye.
  const geo = merge([withAo(cap), withAo(rim, 0.55)])
  if (lower) geo.rotateZ(Math.PI)
  return geo
}

/** A ridge that follows a path over a surface: brows and lips. `out` is the surface normal. */
export function ridge(points: Vector3[], out: Vector3, width: number, height: number, rows = 20): BufferGeometry {
  const spine = spineFrame(points, out.clone().normalize())
  return loft({
    keys: profile(spine.length, [
      [0, 0],
      [0.1, width * 0.55, { front: height / width, back: height / width }],
      [0.45, width, { front: height / width, back: height / width }],
      [0.85, width * 0.6, { front: height / width, back: height / width }],
      [1, 0],
    ]),
    frame: spine.frame,
    rows,
    radial: 12,
  }).geometry
}

export interface BellyOptions {
  /** Height range on the host loft (its `d`), top first. */
  top: number
  bottom: number
  plates: number
  /** Half width in radians around the front, at the top and bottom. */
  spreadTop: number
  spreadBottom: number
  lift: number
}

/**
 * Segmented belly plates laid over the front of a body loft. Each plate bulges and the seams
 * between them sink and darken, so the panel reads as stacked armour without any texture.
 */
export function bellyPlates(host: Loft, o: BellyOptions): BufferGeometry {
  const s0 = host.sAt(o.top)
  const s1 = host.sAt(o.bottom)
  const perPlate = Math.max(5, Math.round(8 * loftDetail()))
  const rows = o.plates * perPlate + 1
  const cols = Math.max(14, Math.round(28 * loftDetail()))
  const positions = new Float32Array(rows * (cols + 1) * 3)
  const colors = new Float32Array(rows * (cols + 1) * 3)
  const uvs = new Float32Array(rows * (cols + 1) * 2)
  const p = new Vector3()
  const n = new Vector3()
  let vi = 0
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1)
    // The seams dip at the centre and turn up at either side.
    const dip = (s1 - s0) * 0.56 * Math.sin(t * Math.PI) / o.plates
    // The panel closes to a rounded point at both ends.
    const close = Math.pow(Math.sin(Math.PI * Math.min(t * 3.2, 0.5)), 0.6) * Math.pow(Math.sin(Math.PI * Math.min((1 - t) * 2.2, 0.5)), 0.7)
    const spread = (o.spreadTop + (o.spreadBottom - o.spreadTop) * t) * close
    // A recessed upper seam and a rounded lower roll, like overlapping scales.
    const f = (i % perPlate) / perPlate
    const plate = smooth(0, 0.52, f) * smooth(1, 0.8, f)
    for (let j = 0; j <= cols; j++) {
      const a = (j / cols) * 2 - 1
      const theta = Math.PI / 2 - a * spread
      const keel = Math.exp(-22 * a * a)
      const s = s0 + (s1 - s0) * t + dip * (0.32 + 0.18 * keel - a * a)
      host.point(s, theta, p)
      host.normal(s, theta, n)
      const edge = Math.pow(Math.max(1 - a * a, 0), 0.35)
      // The rim rests just on the shell rather than sinking into it: a panel that dives under the
      // shell meets it wherever their triangles cross, a jagged stair-step edge. Lying on top, its
      // own smooth outline is the edge.
      const roll = edge * close * (0.14 + plate * (0.58 + 0.2 * keel))
      const h = o.lift * (0.13 + roll)
      p.addScaledVector(n, h)
      positions.set([p.x, p.y, p.z], vi * 3)
      const ao = 0.39 + 0.61 * smooth(0, 0.46, f) * (0.45 + 0.55 * edge)
      colors.set([ao, 1, 0], vi * 3)
      uvs.set([j / cols, t], vi * 2)
      vi++
    }
  }
  const index: number[] = []
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j
      const b = a + cols + 1
      index.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  geo.setAttribute('uv', new BufferAttribute(uvs, 2))
  geo.setAttribute('color', new BufferAttribute(colors, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  // Face the panel outward whichever way the host's angles run.
  const nor = geo.getAttribute('normal')
  const mid = Math.floor(rows / 2) * (cols + 1) + Math.floor(cols / 2)
  host.normal((s0 + s1) / 2, Math.PI / 2, n)
  if (new Vector3().fromBufferAttribute(nor, mid).dot(n) < 0) {
    for (let i = 0; i < index.length; i += 3) {
      const t = index[i + 1]
      index[i + 1] = index[i + 2]
      index[i + 2] = t
    }
    geo.setIndex(index)
    geo.computeVertexNormals()
  }
  return geo
}

/**
 * A thin patch defined by a function over the unit square, with rounded-off corners left to the
 * caller's curves. Used for anything painted onto a shell that needs its own colour.
 */
export function surfacePatch(at: (u: number, t: number) => Vector3, facing: Vector3, cols = 24, rows = 8): BufferGeometry {
  const positions = new Float32Array((rows + 1) * (cols + 1) * 3)
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= cols; j++) {
      const p = at(j / cols, i / rows)
      positions.set([p.x, p.y, p.z], (i * (cols + 1) + j) * 3)
    }
  }
  const index: number[] = []
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j
      const b = a + cols + 1
      index.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const mid = Math.floor(rows / 2) * (cols + 1) + Math.floor(cols / 2)
  if (new Vector3().fromBufferAttribute(geo.getAttribute('normal'), mid).dot(facing) < 0) {
    for (let i = 0; i < index.length; i += 3) {
      const t = index[i + 1]
      index[i + 1] = index[i + 2]
      index[i + 2] = t
    }
    geo.setIndex(index)
    geo.computeVertexNormals()
  }
  return withAo(geo)
}
