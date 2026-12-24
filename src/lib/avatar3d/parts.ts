/**
 * Part generators shared by every species: limb segments, claws, feet, tail lobes, spikes,
 * antennae, eyes, lids, brows, mouths and belly plates. Each returns geometry in its own local
 * space; the rig places it on a bone.
 */
import { BufferAttribute, BufferGeometry, Matrix3, Matrix4, Quaternion, SphereGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { loft, loftDetail, profile, SHELL_BUMP, spineFrame, superellipse, uprightFrame, type Frame, type Loft, type LoftKey } from './loft'

const Z = new Vector3(0, 0, 1)
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * Freeze the texture coordinates and the three projection weights in the same
 * space. Interpolating the weights from smooth normals avoids a little change
 * of pattern at every triangle. The packed weights cost three bytes a vertex.
 */
export function captureSurface(geo: BufferGeometry, attr: 'restPos' | 'workPos', matrix?: Matrix4) {
  const pos = geo.getAttribute('position')
  const nor = geo.getAttribute('normal')
  const coords = new Float32Array(pos.count * 3)
  const weights = new Uint8Array(pos.count * 3)
  const normalMatrix = matrix && new Matrix3().getNormalMatrix(matrix)
  const p = new Vector3()
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i)
    if (matrix) p.applyMatrix4(matrix)
    p.toArray(coords, i * 3)
    p.fromBufferAttribute(nor, i)
    if (normalMatrix) p.applyMatrix3(normalMatrix)
    p.multiply(p)
    p.multiply(p)
    const sum = p.x + p.y + p.z
    const k = sum > 0 ? 255 / sum : 0
    const x = Math.round(k * p.x)
    const y = Math.min(255 - x, Math.round(k * p.y))
    weights[3 * i] = x
    weights[3 * i + 1] = y
    weights[3 * i + 2] = 255 - x - y
  }
  geo.setAttribute(attr, new BufferAttribute(coords, 3))
  geo.setAttribute('tileWeights', new BufferAttribute(weights, 3, true))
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
  /** Broad plates on the primary limbs, a longer arch on the calf. */
  plate?: 'arm' | 'thigh' | 'shin'
  /** Depth as a fraction of width. */
  flat?: number
}

/**
 * One limb segment hanging from its joint down -Y: a tapered, slightly swollen tube whose ends
 * tuck into the joints, darkened toward both ends so joints read without a shadow pass.
 */
export function limbSegment(length: number, r0: number, r1: number, opts: SegmentOptions = {}): BufferGeometry {
  const flat = opts.flat ?? 1
  const calf = opts.plate === 'shin'
  const plated = Boolean(opts.plate)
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
        ...(plated ? [{ d: length * 0.13, r: r0 * 1.08 }] : []),
        { d: length * 0.28, r: r0 * (calf ? 1.22 : plated ? 1.15 : 1.1) },
        { d: length * 0.58, r: r1 * (calf ? 0.99 : 1) },
        { d: length * 0.7, r: r1 * (plated ? 0.9 : 0.93) },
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
    rows: plated ? 24 : opts.cuff ? 19 : 14,
    radial: plated ? 22 : r0 < 0.055 ? 12 : 18,
    ...(plated ? {
      // A rounded crest over the front, full at the top and drawn
      // in above the rolled lip. The back of the calf bows out.
      shape: (k: LoftKey, theta: number): [number, number] => {
        const t = k.d / length
        const belly = smooth(-0.02, 0.27, t) * smooth(0.8, 0.35, t)
        const [x, z] = superellipse(k, theta)
        const ridge = Math.max(0, Math.sin(theta)) ** 8
        const bow = calf ? -0.22 * r0 : 0
        return [x, z * (1 + belly * ridge * 0.16) + bow * belly]
      },
    } : {}),
    ao: (k, _s, theta) => {
      const t = k.d / length
      const end = smooth(0, 0.18, t) * (opts.pointed ? 1 : smooth(0.96, 0.86, t))
      if (!plated) return 0.76 + 0.24 * end
      const seam = Math.exp(-(((t - 0.712) / 0.043) ** 2))
      const sides = 1 - Math.abs(Math.cos(theta)) ** 6 * 0.16
      return (0.58 + 0.42 * end - 0.36 * seam) * sides
    },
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
  fingerSurface: Loft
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
  // A ridged shield rises from the wrist. Its two channels diverge
  // over the broad palm, then flow into the outer curve of the pincer.
  const channel = (t: number, x: number) => {
    const arch = Math.sin(Math.PI * smooth(0.04, 0.82, t))
    const offset = x + 0.08 + 0.42 * t
    const d = Math.abs(offset) - (0.11 + 0.29 * arch)
    return Math.exp(-d * d * 64) * arch * (offset < 0 ? 1 : 0.68)
  }
  const palmLoft = loft({
    keys: profile(palmSpine.length, [
      [0, 0],
      [0.07, 0.124 * b, { front: style.depth * 1.15, back: style.depth * 1.15 }],
      [0.26, 0.235 * b, { front: style.depth, back: style.depth, n: 2.18 }],
      [0.44, 0.233 * b, { front: style.depth, back: style.depth, n: 2.24 }],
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
      const t = k.d / palmSpine.length
      const u = Math.cos(theta)
      const keel = Math.exp(-12 * (u + 0.12 + 0.36 * t) ** 2) * Math.sin(Math.PI * t)
      return [x, z * (1 + 0.13 * keel - 0.145 * channel(t, u))]
    },
    ao: (k, _s, theta) => {
      const t = k.d / palmSpine.length
      const u = Math.cos(theta)
      const joint = smooth(0.48, 0.94, u) * Math.exp(-70 * (t - 0.39) ** 2)
      return 0.68 + 0.32 * smooth(0, 0.18, t) - 0.55 * channel(t, u) - 0.28 * joint
    },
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
    ao: (k, s, theta) => 0.48 + 0.52 * smooth(0.05, 0.4, s) -
      0.18 * smooth(0.5, 0.96, -Math.cos(theta)) * smooth(0.85, 0.58, s),
  })

  // The shield is lightly textured. Contact polishes the ends and
  // the inside edges smooth. Keep all three regions on the same mesh.
  const polish = (geo: BufferGeometry, side: number) => {
    const uv = geo.getAttribute('uv')
    const color = geo.getAttribute('color')
    for (let i = 0; i < uv.count; i++) {
      const inside = smooth(0.48, 1, side * Math.cos(2 * Math.PI * uv.getX(i)))
      const t = uv.getY(i)
      const tip = Math.max(smooth(0.61, 0.97, t), inside * smooth(0.34, 0.64, t))
      color.setZ(i, 0.49 - 0.44 * tip)
      color.setY(i, 1 - 0.13 * inside)
      // A darker, hardened cap on the working edge of each claw.
      color.setX(i, color.getX(i) * (1 - 0.38 * smooth(0.71, 0.98, t + 0.04 * inside)))
    }
    return geo
  }
  // A glove follows the smooth surfaces. Teeth and shell spines would be
  // hidden inside it and get duplicated on its outer surface by the fitter.
  const glove = {
    palm: polish(palmLoft.geometry, 1),
    finger: polish(fingerLoft.geometry, -1),
  }
  const base = {
    palmSurface: palmLoft,
    fingerSurface: fingerLoft,
    smooth: glove,
    hinge,
    grip: new Vector3(0.02, -0.42 - 0.3 * reach, 0),
  }
  if (bothGloved) return { ...base, ...glove }

  // Blunt scallops with a broad, embedded root, swept a little toward
  // the tip. The local axes follow the palm so the edges stay seated
  // through every combination of finger length and shell thickness.
  const scallop = (host: Loft, s: number, angle: number, width: number, height: number) => {
    const normal = host.normal(s, angle)
    const along = host.point(s + 0.005, angle).sub(host.point(s - 0.005, angle)).normalize()
    const across = along.clone().cross(normal).normalize()
    const basis = new Matrix4().makeBasis(along, normal, across).setPosition(host.point(s, angle))
    const geo = loft({
      keys: [
        { d: -height * 0.78, r: 0 },
        { d: -height * 0.18, r: width, front: 0.7, back: 0.7 },
        { d: height * 0.32, r: width * 0.65, x: 0.26 * width, front: 0.8, back: 0.8 },
        { d: height * 0.83, r: width * 0.34, x: 0.54 * width },
        { d: height, r: 0, x: 0.62 * width },
      ],
      frame: uprightFrame, rows: 7, radial: 10,
      ao: (k) => 0.59 + 0.41 * smooth(-0.15, 0.59, k.d / height),
    }).geometry
    return surface(geo.applyMatrix4(basis), { bump: 0.12 })
  }
  const teeth = (host: Loft, angle: number, start: number, step: number, count: number) =>
    Array.from({ length: count }, (_, i) => {
      const size = (i % 2 ? 0.024 : 0.038) * (1 - 0.1 * i)
      return scallop(host, start + i * step, angle, size, size * 0.86)
    })
  const palmTeeth = teeth(palmLoft, 0, 0.61, 0.062, 5)
  const fingerTeeth = teeth(fingerLoft, Math.PI, 0.42, 0.11, 4)
  const spines = [0.21, 0.31, 0.41, 0.51].flatMap((s, i) =>
    [-1, 1].map(sign => scallop(palmLoft, s + 0.014 * sign, Math.PI + sign * 0.33, 0.069 - 0.005 * i, 0.042 - 0.005 * i)),
  )

  return {
    ...base,
    palm: merge([glove.palm, ...palmTeeth, ...spines]),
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
  const segments = Math.max(24, Math.round(36 * loftDetail()))
  const g = new SphereGeometry(radius, segments, Math.round(segments * 0.72))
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
  // Sweep one continuous profile from crown to waterline. Two intersecting
  // shells leave a hard seam that flashes when the lid rolls over the eye.
  const over = 0.16
  const cols = Math.max(24, Math.round(36 * loftDetail()))
  const cap = Math.max(7, Math.round(12 * loftDetail()))
  const outer = lower ? 1.054 : 1.07
  const width = lower ? 0.07 : 0.085
  const profile: [number, number, number][] = []
  for (let i = 0; i <= cap; i++) {
    const a = (Math.PI / 2 - 0.19) * i / cap
    profile.push([outer * Math.sin(a), outer * Math.cos(a), 1])
  }
  // The free edge rolls over a darker inset, just inside the eyeball.
  profile.push([outer, 0.12, 0.95], [outer + width * 0.62, 0.075, 0.82],
    [outer + width, 0.024, 0.72], [outer + width * 0.92, -0.02, 0.57],
    [outer + width * 0.55, -0.055, 0.38], [outer, -0.066, 0.21], [0.98, -0.044, 0.16])
  const geo = withAo(new SphereGeometry(radius, cols, profile.length - 1, -over, Math.PI + 2 * over, 0, Math.PI / 2))
  const pos = geo.getAttribute('position')
  const nor = geo.getAttribute('normal')
  const color = geo.getAttribute('color')
  const n = new Vector3()
  for (let j = 0; j <= cols; j++) {
    const a = -over + (Math.PI + 2 * over) * j / cols
    const x = -Math.cos(a)
    const z = Math.sin(a)
    for (let i = 0; i < profile.length; i++) {
      const [r, y, shade] = profile[i]
      const [r0, y0] = profile[Math.max(0, i - 1)]
      const [r1, y1] = profile[Math.min(profile.length - 1, i + 1)]
      const k = i * (cols + 1) + j
      pos.setXYZ(k, radius * r * x, radius * y, radius * r * z)
      if (!i) n.set(0, 1, 0)
      else n.set((y0 - y1) * x, r1 - r0, (y0 - y1) * z).normalize()
      nor.setXYZ(k, n.x, n.y, n.z)
      color.setXYZ(k, shade, 1, 0.12)
    }
  }
  if (lower) geo.rotateZ(Math.PI)
  // Arc both waterlines around the same globe. A matching bend on both
  // halves keeps a closed blink sealed and avoids a ruler-straight grin.
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / radius
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const angle = 0.31 * x * x - 0.056
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    pos.setXYZ(i, x * radius, c * y - s * z, s * y + c * z)
    // Inverse transpose of the bend, including the slope across the lid.
    const ny = nor.getY(i)
    const nz = nor.getZ(i)
    n.set(nor.getX(i) + 0.62 * x * (ny * z - nz * y) / radius, c * ny - s * nz, s * ny + c * nz).normalize()
    nor.setXYZ(i, n.x, n.y, n.z)
  }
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
  /** Paired blocks either side of a groove, instead of scales right across. */
  abs?: boolean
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
    const dip = o.abs ? 0 : (s1 - s0) * 0.56 * Math.sin(t * Math.PI) / o.plates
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
      const roll = edge * close * (0.14 + plate * (0.58 + 0.2 * keel)) * (o.abs ? 1 - 0.9 * Math.exp(-70 * a * a) : 1)
      const h = o.lift * (0.13 + roll)
      p.addScaledVector(n, h)
      positions.set([p.x, p.y, p.z], vi * 3)
      const ao = 0.39 + 0.61 * smooth(0, 0.46, f) * (0.45 + 0.55 * edge) * (o.abs ? 1 - 0.5 * Math.exp(-90 * a * a) : 1)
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
