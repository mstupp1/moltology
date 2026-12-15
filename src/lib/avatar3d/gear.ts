/**
 * Gear. Every item is built for a socket of radius 1 and scaled to the socket it lands on, so
 * one hat fits any head shape or species. Items carry their own materials.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, LatheGeometry, Mesh, MeshPhysicalMaterial, PlaneGeometry, RingGeometry, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, type Material, type Quaternion } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { AvatarAccessory } from '../avatar/traits'
import type { HeadWear } from '../gear/types'
import type { Rig, SocketInfo } from './rig'
import { loftDetail } from './loft'
import { visorEdgeMaterial, visorGlassMaterial, workedSurface } from './materials'

export interface GearItem {
  /** Props have one pivot between the fingers. Adjust it after the wrist turns. */
  grip?: { bone: string; model: Group; update: (orientation: Quaternion) => void }
  dispose: () => void
}

interface SocketGear extends GearItem {
  socket: string
  node: Group
}

/** Colours a hat takes from its catalog entry. Left out, each hat uses its own. */
export interface GearColours {
  material: string
  trim: string
  accent: string
}

function item(socket: string, build: (add: (geo: Mesh['geometry'], material: Material) => Mesh) => void): SocketGear {
  const node = new Group()
  const owned = new Set<Material>()
  const parts: Mesh[] = []
  build((geometry, material) => {
    const mesh = new Mesh(geometry, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    node.add(mesh)
    owned.add(material)
    parts.push(mesh)
    return mesh
  })
  // Socket parts are authored in the same local space. Batch opaque stock shapes
  // with the same finish, leaving lenses, special render order and shadow passes alone.
  const batches = new Map<Material, Mesh[]>()
  for (const mesh of parts) {
    const { material, geometry } = mesh
    if (Array.isArray(material) || material.transparent || !mesh.castShadow || !mesh.receiveShadow || mesh.renderOrder) continue
    if (!geometry.index || !geometry.attributes.uv || Object.keys(geometry.attributes).length !== 3) continue
    const batch = batches.get(material) ?? []
    batch.push(mesh)
    batches.set(material, batch)
  }
  for (const batch of batches.values()) {
    if (batch.length < 2) continue
    const merged = mergeGeometries(batch.map((m) => m.geometry))
    if (!merged) continue
    batch[0].geometry = merged
    for (const mesh of batch.slice(1)) mesh.removeFromParent()
  }
  return {
    socket,
    node,
    dispose: () => {
      node.removeFromParent()
      for (const mesh of node.children) if (mesh instanceof Mesh) mesh.geometry.dispose()
      for (const material of owned) material.dispose()
    },
  }
}

const metal = (color: string, roughness = 0.24) => workedSurface(new MeshPhysicalMaterial({ color: new Color(color), metalness: 1, roughness, clearcoat: 0.3 }), 'metal')
const gloss = (color: string) => new MeshPhysicalMaterial({ color: new Color(color), roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 })
const darker = (hex: string, by: number) => `#${new Color(hex).multiplyScalar(1 - by).getHexString()}`
/** Felt and feathers: matte, with a faint sheen in its own colour so dark cloth stays dark. */
const felt = (color: string) => workedSurface(new MeshPhysicalMaterial({ color: new Color(color), roughness: 0.95, sheen: 0.5, sheenRoughness: 0.8, sheenColor: new Color(color).lerp(new Color('#ffffff'), 0.35) }), 'cloth')
const cloth = (color: string) => workedSurface(new MeshPhysicalMaterial({ color: new Color(color), roughness: 0.9, sheen: 1, sheenRoughness: 0.8, sheenColor: new Color('#ffffff') }), 'cloth')

/** The visor's lens: an ellipse round the head axis, in face-socket units. */
interface VisorFit {
  /** Height of the lens centre and the lens itself. */
  y: number
  h: number
  /** Depth of the head axis, and the ellipse's half width and half depth. */
  cz: number
  a: number
  b: number
}

const VISOR_FALLBACK: VisorFit = { y: 0.02, h: 0.62, cz: -0.98, a: 1.12, b: 1.12 }

/**
 * Size the visor to this head: wide and deep enough to pass in front of both eyes (lids included)
 * and outside the shell at every height the lens covers, with a small gap so it never clips.
 */
function visorFit(rig: Rig): VisorFit | null {
  const face = rig.sockets.get('face')
  const head = rig.wear?.head
  if (!face?.at || !head) return null
  const r = face.radius
  const local = (p: Vector3) => p.clone().sub(face.at!).divideScalar(r)
  const eyes = (['L', 'R'] as const).flatMap((tag) => {
    const socket = rig.bones.get(`eyeSocket${tag}`)
    if (!socket || !rig.bones.has(`eye${tag}`)) return []
    const centre = local(rig.restWorldOf(`eye${tag}`).position)
    const size = (head.eyeRadius * 1.12) / r
    return [{ centre, wide: size * socket.scale.x, high: size * socket.scale.y }]
  })
  if (!eyes.length) return null
  const y = eyes.reduce((s, e) => s + e.centre.y, 0) / eyes.length
  const h = Math.min(...eyes.map((e) => e.high)) * 1.5
  const pts: { x: number; z: number }[] = []
  for (const e of eyes) {
    for (let i = 0; i < 24; i++) {
      const t = (i / 24) * Math.PI * 2
      pts.push({ x: e.centre.x + Math.cos(t) * e.wide, z: e.centre.z + Math.sin(t) * e.wide })
    }
  }
  const atHeight = (dy: number) => head.loft.sAt(face.at!.y + (y + dy) * r)
  const mid = atHeight(0)
  const cz = (local(head.loft.point(mid, 0)).z + local(head.loft.point(mid, Math.PI)).z) / 2
  for (const dy of [-h / 2, 0, h / 2]) {
    const s = atHeight(dy)
    for (let i = 0; i <= 24; i++) {
      const p = local(head.loft.point(s, (i / 24) * Math.PI))
      pts.push({ x: p.x, z: p.z })
    }
  }
  const gap = 0.05
  const a = Math.max(...pts.map((p) => Math.abs(p.x))) + gap
  let b = 0
  for (const p of pts) {
    const k = 1 - (p.x / a) ** 2
    if (k > 0.05 && p.z > cz) b = Math.max(b, (p.z - cz) / Math.sqrt(k))
  }
  return { y, h, cz, a, b: b + gap }
}

interface VisorLayout {
  y: number
  halfH: number
  cz: number
  a: number
  b: number
  sweep: number
  faceAt?: Vector3
  radius?: number
  head?: NonNullable<Rig['wear']>['head']
  isCrab: boolean
}

const VISOR_LAYOUT_FALLBACK: VisorLayout = { y: 0.02, halfH: 0.34, cz: -0.98, a: 1.04, b: 1.08, sweep: 1.04, isCrab: false }

interface SweepFrame {
  pos: Vector3
  right: Vector3
  up: Vector3
  sx?: number
  sy?: number
}

/**
 * Sweep a 2D closed profile (CCW in `(right, up)`) along a chain of frames. Splits vertices per
 * profile facet so curves shade smoothly along the spine while chamfers stay crisp around it.
 */
function sweepProfile(frames: SweepFrame[], profile: readonly [number, number][], closedEndCaps = true): BufferGeometry {
  const n = frames.length
  const k = profile.length
  const verts: number[] = []
  const index: number[] = []

  // Orient each frame's `up` perpendicular to `forward` so `(up x right) . forward > 0`.
  const oriented = frames.map((f, i) => {
    const prev = frames[Math.max(0, i - 1)].pos
    const next = frames[Math.min(n - 1, i + 1)].pos
    const fwd = next.clone().sub(prev).normalize()
    const right = f.right.clone().addScaledVector(fwd, -f.right.dot(fwd)).normalize()
    const up = new Vector3().crossVectors(right, fwd).normalize()
    if (up.dot(f.up) < 0) up.negate()
    const flip = new Vector3().crossVectors(up, right).dot(fwd) < 0
    return { pos: f.pos, right, up, sx: f.sx ?? 1, sy: f.sy ?? 1, fwd, flip }
  })

  for (let seg = 0; seg < k; seg++) {
    const [ax, ay] = profile[seg]
    const [bx, by] = profile[(seg + 1) % k]
    const base = verts.length / 3
    for (let i = 0; i < n; i++) {
      const f = oriented[i]
      const pa = f.pos.clone().addScaledVector(f.right, ax * f.sx).addScaledVector(f.up, ay * f.sy)
      const pb = f.pos.clone().addScaledVector(f.right, bx * f.sx).addScaledVector(f.up, by * f.sy)
      verts.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z)
    }
    for (let i = 0; i < n - 1; i++) {
      const a0 = base + i * 2
      const b0 = a0 + 1
      const a1 = a0 + 2
      const b1 = a0 + 3
      if (oriented[i].flip) index.push(a0, b0, a1, b0, b1, a1)
      else index.push(a0, a1, b0, b0, a1, b1)
    }
  }

  if (closedEndCaps && n >= 2) {
    const addCap = (f: (typeof oriented)[number], atStart: boolean) => {
      const base = verts.length / 3
      for (const [px, py] of profile) {
        const p = f.pos.clone().addScaledVector(f.right, px * f.sx).addScaledVector(f.up, py * f.sy)
        verts.push(p.x, p.y, p.z)
      }
      const swapCap = atStart ? f.flip : !f.flip
      for (let i = 1; i < k - 1; i++) {
        if (swapCap) index.push(base, base + i + 1, base + i)
        else index.push(base, base + i, base + i + 1)
      }
    }
    addCap(oriented[0], true)
    addCap(oriented[n - 1], false)
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

/**
 * Fit the contoured shield visor tightly around both eyes (using true oriented eyelid bounds so
 * wide eyes don't inflate Z depth), clear of the mouth on every crab and lobster head shape.
 */
function visorLayout(rig?: Rig): VisorLayout {
  const face = rig?.sockets.get('face')
  const head = rig?.wear?.head
  if (!rig || !face?.at || !head) return VISOR_LAYOUT_FALLBACK
  const r = face.radius
  const local = (p: Vector3) => p.clone().sub(face.at!).divideScalar(r)

  const eyePts: Vector3[] = []
  let eyeSumY = 0
  let eyeCount = 0
  let eyeMinY = Infinity
  let eyeMaxY = -Infinity
  let eyeOuterX = 0

  for (const tag of ['L', 'R'] as const) {
    const socket = rig.bones.get(`eyeSocket${tag}`)
    if (!socket || !rig.bones.has(`eye${tag}`)) continue
    const centre = local(rig.restWorldOf(`eye${tag}`).position)
    const q = rig.restWorldOf(`eyeSocket${tag}`).quaternion
    const eyelidR = (head.eyeRadius * 1.18) / r
    const rx = eyelidR * socket.scale.x
    const ry = eyelidR * socket.scale.y
    const rz = eyelidR * socket.scale.z
    eyeSumY += centre.y
    eyeCount++
    for (let j = 0; j <= 6; j++) {
      const phi = (j / 6) * (Math.PI * 0.65)
      const sp = Math.sin(phi)
      const cp = Math.cos(phi)
      for (let i = 0; i < 16; i++) {
        const th = (i / 16) * Math.PI * 2
        const pt = new Vector3(Math.cos(th) * sp * rx, Math.sin(th) * sp * ry, cp * rz).applyQuaternion(q).add(centre)
        eyePts.push(pt)
        eyeMinY = Math.min(eyeMinY, pt.y)
        eyeMaxY = Math.max(eyeMaxY, pt.y)
        eyeOuterX = Math.max(eyeOuterX, Math.abs(pt.x))
      }
    }
  }
  if (!eyeCount) return VISOR_LAYOUT_FALLBACK

  const y = eyeSumY / eyeCount
  const eyeHalfSpanY = (eyeMaxY - eyeMinY) / 2
  const mouthLocalY = (head.mouthY - face.at.y) / r
  const maxHalfH = Math.max(0.24, y - mouthLocalY - 0.13)
  const halfH = Math.min(eyeHalfSpanY * 0.84, maxHalfH)

  const atHeight = (dy: number) => head.loft.sAt(face.at!.y + (y + dy) * r)
  const mid = atHeight(0)
  const cz = (local(head.loft.point(mid, 0)).z + local(head.loft.point(mid, Math.PI)).z) / 2

  const shellPts: Vector3[] = []
  let headHalfX = 0
  for (const dy of [-halfH, -halfH * 0.5, 0, halfH * 0.5, halfH]) {
    const s = atHeight(dy)
    for (let i = 0; i <= 32; i++) {
      const p = local(head.loft.point(s, (i / 32) * Math.PI))
      shellPts.push(p)
      headHalfX = Math.max(headHalfX, Math.abs(p.x))
    }
  }

  const gap = 0.055
  const a = Math.max(headHalfX, eyeOuterX) + gap
  const eyeTargetX = eyeOuterX + Math.min(0.2, halfH * 0.45)
  const sweep = Math.min(1.12, Math.max(0.76, Math.asin(Math.min(0.94, eyeTargetX / a))))
  const maxX = a * Math.sin(sweep) + 0.05

  let b = 0
  const camberAt = (py: number) => {
    const v = Math.max(-1, Math.min(1, (py - y) / Math.max(halfH, 1e-4)))
    return halfH * 0.14 * (1 - v * v) + halfH * 0.07 * v
  }
  for (const p of [...eyePts, ...shellPts]) {
    if (Math.abs(p.x) > maxX) continue
    const k = 1 - (p.x / a) ** 2
    if (k > 0.06 && p.z > cz) {
      b = Math.max(b, (p.z + gap - camberAt(p.y) - cz) / Math.sqrt(k))
    }
  }

  return {
    y,
    halfH,
    cz,
    a,
    b: Math.max(b, 0.55),
    sweep,
    faceAt: face.at,
    radius: r,
    head,
    isCrab: rig.wear?.race === 'crab',
  }
}

/**
 * A soft cone for a pointed hat, slouching over: `bend` is how far the tip leans sideways (x),
 * `droop` how far it falls back down, `back` how far it leans back (negative z). Returns the
 * cone and where its tip ends up.
 */
function slouch(r: number, h: number, bend: number, droop: number, back: number): { geo: BufferGeometry; tip: Vector3 } {
  const geo = new CylinderGeometry(0.04, r, h, 40, 28, true)
  geo.translate(0, h / 2, 0)
  const at = (t: number) => new Vector3(bend * t * t, h * t - droop * t * t * t, back * t * t)
  const pos = geo.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, pos.getY(i) / h))
    const centre = at(t)
    pos.setXYZ(i, pos.getX(i) + centre.x, centre.y, pos.getZ(i) + centre.z)
  }
  geo.computeVertexNormals()
  const tip = at(1)
  return { geo, tip }
}

/** Whether a hat or helmet already occupies the crown, so headsets route behind the head instead. */
function headOccupied(rig?: Rig): boolean {
  const head = rig?.sockets.get('head')
  return Boolean(head?.node.children.length || head?.node.userData?.occupied)
}

/** The brow can sit above the hat socket, especially on short lobster heads.
 * Roll the front up over it, keeping the back seated against the shell. */
function brimFit(rig?: Rig) {
  const seat = rig?.sockets.get('head')
  const brow = rig?.restWorldOf('browL').position
  const head = rig?.wear?.head
  // The crab socket has a fixed radius even on broader shells. Raise the band
  // just enough to keep its rolled lower edge above the shell at the sides.
  const seatWidth = seat?.at && head ? head.loft.key(head.loft.sAt(seat.at.y)).r / seat.radius : 1
  const liftAtSeat = Math.max(0, seatWidth - 1) * 0.26
  const rise = seat?.at && brow ? (brow.y - seat.at.y) / seat.radius : 0
  return (geo: BufferGeometry) => {
    const p = geo.attributes.position
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i)
      const z = p.getZ(i)
      const t = Math.min(1, Math.max(0, (z + 0.35) / 1.2))
      const front = t * t * (3 - 2 * t)
      const lift = (liftAtSeat + Math.max(0, rise + 0.21 - liftAtSeat) * front) * Math.min(1, Math.max(0, 1 - y / 0.95))
      p.setY(i, y + lift)
    }
    geo.computeVertexNormals()
    return geo
  }
}

/** A soft brim with a bound edge. Stitch rows follow the same flare and curl as the cloth. */
function brimHat(rig: Rig | undefined, c: GearColours | undefined, bucket: boolean): SocketGear {
  const crab = rig?.wear?.race === 'crab'
  const radius = bucket ? (crab ? 1.8 : 1.64) : 2.64
  const hat = item('head', (add) => {
    const fit = brimFit(rig)
    const color = c?.material ?? (bucket ? '#6b3cff' : '#d8c193')
    const fabric = felt(color)
    fabric.side = 2
    const trim = felt(c?.trim ?? (bucket ? '#ff4f9a' : '#55624d'))
    const shade = felt(darker(color, bucket ? 0.25 : 0.14))
    const crown = (profile: [number, number][]) =>
      fit(new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 48))
    add(crown(bucket ? [
      [1.08, 0.02], [1.09, 0.16], [1.01, 0.54], [0.97, 0.72], [0.92, 0.77], [0.78, 0.79], [0, 0.81],
    ] : [
      [1.07, 0.02], [1.06, 0.3], [1, 0.54], [0.86, 0.7], [0.63, 0.81], [0.35, 0.86], [0, 0.87],
    ]), fabric)

    const brim = (geo: BufferGeometry) => {
      const p = geo.attributes.position
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i)
        const z = p.getZ(i)
        const t = (Math.hypot(x, z) - 1.06) / (radius - 1.06)
        const curl = (bucket ? 0.08 : 0.21) * (x / radius) ** 2
        const dip = bucket && !crab ? 0.38 : 0.21
        const upturn = Math.max(0, z / radius) * (bucket && !crab ? 0.24 : 0.105)
        p.setY(i, p.getY(i) + 0.11 - dip * t + t * (curl + upturn))
      }
      return fit(geo)
    }
    add(brim(new RingGeometry(1.06, radius, 64, 10).rotateX(-Math.PI / 2)), fabric)
    const piping = (r: number, tube: number) => brim(new TorusGeometry(r, tube, 6, 64).rotateX(Math.PI / 2))
    add(piping(radius, 0.04), shade)
    if (bucket) {
      for (const t of [0.25, 0.55, 0.84]) add(piping(1.06 + (radius - 1.06) * t, 0.016), trim)
      add(fit(new TorusGeometry(0.961, 0.023, 6, 48).rotateX(Math.PI / 2).translate(0, 0.726, 0)), shade)
      // Paired eyelets on each side of the canvas.
      for (const side of [-1, 1]) {
        for (const z of [-0.19, 0.19]) {
          const mount = (g: BufferGeometry) => fit(g.rotateX(-0.2).translate(0, 0.46, 1.03).rotateY(side * Math.PI / 2 + z))
          add(mount(new TorusGeometry(0.053, 0.018, 6, 16)), trim)
          add(mount(new CircleGeometry(0.05, 16)), shade)
        }
      }
    } else {
      add(crown([[1.07, 0.1], [1.105, 0.13], [1.087, 0.34], [1.04, 0.37]]), trim)
      for (const r of [1.3, 1.55, 1.8, 2.05, 2.3, 2.54]) add(piping(r, 0.014), shade)
      // Gather both ends of the ribbon into a knot just off centre.
      const bow = (g: BufferGeometry) => fit(g.translate(0, 0.25, 1.11).rotateY(-0.84))
      for (const side of [-1, 1]) {
        const loop = new TorusGeometry(0.14, 0.054, 8, 20).scale(1.32, 0.68, 1)
        add(bow(loop.rotateZ(side * 0.27).translate(side * 0.2, 0, 0)), trim)
      }
      add(bow(new SphereGeometry(0.12, 16, 10).scale(0.76, 1.1, 0.88)), trim)
    }
  })
  hat.node.userData.brimRadius = radius
  return hat
}

/** Every hat and face accessory build. A new hat goes in HATS, a new face piece in FACE_GEAR (src/lib/gear/types.ts). */
const HEAD_GEAR: Record<HeadWear, (socket?: SocketInfo, c?: GearColours, rig?: Rig) => SocketGear> = {
  santa_hat: (_s, c) =>
    item('head', (add) => {
      // Plush red, slouching over to one side, a thick fur band and a pom at the tip.
      const red = felt(c?.material ?? '#c0182c')
      const fur = cloth(c?.trim ?? '#f7f3ec')
      const { geo, tip } = slouch(1.05, 2.1, 1.15, 0.75, 0.15)
      add(geo, red)
      const band = new TorusGeometry(1.08, 0.22, 14, 48)
      band.rotateX(Math.PI / 2)
      band.scale(1, 0.85, 1)
      band.translate(0, 0.06, 0)
      add(band, fur)
      const pom = new IcosahedronGeometry(0.27, 3)
      pom.translate(tip.x, tip.y, tip.z)
      add(pom, fur)
    }),
  elf_hat: (_s, c) =>
    item('head', (add) => {
      // A tall green point leaning back, a scalloped red band of points, a gold bell at the tip.
      const green = felt(c?.material ?? '#2f7a3a')
      const band = felt(c?.trim ?? '#c0182c')
      band.side = 2
      const { geo, tip } = slouch(1.02, 2.7, 0.45, 0.3, -0.75)
      add(geo, green)
      const ring = new CylinderGeometry(1.08, 1.1, 0.26, 40, 1, true)
      ring.translate(0, 0.12, 0)
      add(ring, band)
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2
        const point = new ConeGeometry(0.2, 0.32, 3)
        point.rotateX(Math.PI)
        point.scale(1, 1, 0.3)
        point.rotateY(Math.PI / 2 - a)
        point.translate(Math.cos(a) * 1.11, -0.11, Math.sin(a) * 1.11)
        add(point, band)
      }
      const bell = new SphereGeometry(0.15, 16, 12)
      bell.translate(tip.x, tip.y - 0.08, tip.z)
      add(bell, metal(c?.accent ?? '#e8c25a'))
    }),
  top_hat: (_s, c) =>
    item('head', (add) => {
      // A snowman's top hat: a tall crown, a stiff brim curled at the sides, a band and a sprig of holly.
      const hatFelt = new MeshPhysicalMaterial({ color: new Color(c?.material ?? '#1b1a20'), roughness: 0.55, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new Color('#5a5a66') })
      const crown = new CylinderGeometry(0.86, 0.8, 1.15, 40)
      crown.translate(0, 0.62, 0)
      add(crown, hatFelt)
      const brim = new CylinderGeometry(1.5, 1.5, 0.07, 48, 1)
      const pos = brim.getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        pos.setY(i, pos.getY(i) + 0.16 * (x / 1.5) ** 2)
      }
      brim.scale(1, 1, 0.9)
      brim.translate(0, 0.06, 0)
      brim.computeVertexNormals()
      add(brim, hatFelt)
      const ribbon = felt(c?.trim ?? '#c0182c')
      const band = new CylinderGeometry(0.825, 0.81, 0.2, 40, 1, true)
      band.translate(0, 0.2, 0)
      ribbon.side = 2
      add(band, ribbon)
      // Holly at the front right: two leaves and three berries.
      const leafMat = felt(c?.accent ?? '#2f7a3a')
      for (const s of [1, -1]) {
        const leaf = new SphereGeometry(0.2, 12, 8)
        leaf.scale(1, 0.42, 0.14)
        leaf.rotateZ(s * 0.45)
        leaf.rotateY(-0.5)
        leaf.translate(0.48 + s * 0.15, 0.26 + 0.05, 0.62)
        add(leaf, leafMat)
      }
      for (const [x, y] of [[0.44, 0.24], [0.52, 0.2], [0.48, 0.32]]) {
        const berry = new SphereGeometry(0.06, 12, 10)
        berry.translate(x, y, 0.72)
        add(berry, gloss(c?.trim ?? '#c0182c'))
      }
    }),
  menorah_hat: (_s, c) =>
    item('head', (add) => {
      // A soft felt cap with a menorah standing on top: a central stem, four curved arms each
      // side, nine candles with the helper candle (shamash) set higher in the middle, all lit.
      add(new SphereGeometry(1.1, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.78, 1), felt(c?.material ?? '#1f4c9e'))
      const rim = new TorusGeometry(1.09, 0.08, 8, 48)
      rim.rotateX(Math.PI / 2)
      add(rim, felt(c ? darker(c.material, 0.25) : '#173a7a'))
      const silver = metal(c?.trim ?? '#d9dde6', 0.2)
      const foot = 0.8
      const top = 1.75
      const base = new CylinderGeometry(0.2, 0.32, 0.12, 24)
      base.translate(0, foot, 0)
      add(base, silver)
      const stem = new CylinderGeometry(0.07, 0.09, top - foot, 14)
      stem.translate(0, (top + foot) / 2, 0)
      add(stem, silver)
      const wax = new MeshPhysicalMaterial({ color: new Color('#f4f1e8'), roughness: 0.55, clearcoat: 0.2 })
      const flame = new MeshPhysicalMaterial({ color: new Color(c?.accent ?? '#ffc24a'), emissive: new Color(c?.accent ?? '#ffb13b'), emissiveIntensity: 1.6, roughness: 0.4 })
      const candle = (x: number, y: number) => {
        const cup = new CylinderGeometry(0.1, 0.065, 0.09, 14)
        cup.translate(x, y, 0)
        add(cup, silver)
        const body = new CylinderGeometry(0.055, 0.055, 0.34, 12)
        body.translate(x, y + 0.21, 0)
        add(body, wax)
        const f = new SphereGeometry(0.065, 12, 10)
        f.scale(0.75, 1.6, 0.75)
        f.translate(x, y + 0.47, 0)
        add(f, flame).castShadow = false
      }
      for (let k = 1; k <= 4; k++) {
        const r = k * 0.26
        const arm = new TorusGeometry(r, 0.05, 10, 36, Math.PI)
        arm.rotateZ(Math.PI)
        arm.translate(0, top, 0)
        add(arm, silver)
        for (const s of [1, -1]) candle(s * r, top + 0.04)
      }
      // The shamash, raised on its own taller cup.
      const riser = new CylinderGeometry(0.07, 0.07, 0.22, 12)
      riser.translate(0, top + 0.11, 0)
      add(riser, silver)
      candle(0, top + 0.26)
    }),
  crown: (_s, c) =>
    item('head', (add) => {
      const gold = metal(c?.material ?? '#f5b93a')
      // A rolled band rises into five swept points. Deform each horizontal ring by
      // the same scallop so the lip keeps its thickness all the way to the peaks.
      const band = new LatheGeometry([
        new Vector2(0.92, 0.04), new Vector2(0.98, -0.03), new Vector2(1.04, 0.01),
        new Vector2(1.055, 0.07), new Vector2(1.02, 0.11), new Vector2(1.065, 0.33),
        new Vector2(1.095, 0.38), new Vector2(1.09, 0.42), new Vector2(1.005, 0.42),
        new Vector2(0.97, 0.36), new Vector2(0.92, 0.04),
      ], 80)
      const pos = band.getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        const a = Math.atan2(pos.getX(i), pos.getZ(i))
        const peak = ((1 + Math.cos(5 * a)) / 2) ** 3
        const h = Math.max(0, Math.min(1, (pos.getY(i) - 0.11) / 0.25))
        pos.setY(i, pos.getY(i) + h * peak * 0.46)
      }
      band.computeVertexNormals()
      add(band, gold)
      const jewels = [c?.accent ?? '#e8364f', '#22d3ee'].map((color) =>
        new MeshPhysicalMaterial({ color, roughness: 0.12, clearcoat: 1, emissive: new Color(darker(color, 0.72)) }))
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2
        const orb = new SphereGeometry(0.085, 12, 8)
        orb.translate(0, 0.9, 1.045).rotateY(a)
        add(orb, gold)
        const bezel = new TorusGeometry(0.131, 0.024, 6, 12)
        bezel.scale(1, 1.26, 1).translate(0, 0.32, 1.06).rotateY(a)
        add(bezel, gold)
        const gem = new SphereGeometry(0.126, 10, 6)
        gem.scale(1, 1.26, 0.66).translate(0, 0.32, 1.068).rotateY(a)
        add(gem, jewels[i % 2])
      }
    }),
  hard_hat: (_s, c) =>
    item('head', (add) => {
      const shell = gloss(c?.material ?? '#ffc928')
      const trim = c ? gloss(c.trim) : shell
      const dome = new SphereGeometry(1.12, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2)
      dome.scale(1, 0.86, 1.04)
      add(dome, shell)
      // Bevel the brim and roll it underneath. Three moulded ribs follow the dome.
      const brim = new LatheGeometry([
        new Vector2(0.9, -0.02), new Vector2(1.31, -0.02), new Vector2(1.36, 0.008),
        new Vector2(1.36, 0.04), new Vector2(1.32, 0.07), new Vector2(0.9, 0.1),
      ], 48)
      brim.scale(1, 1, 1.12).translate(0, 0, 0.1)
      add(brim, shell)
      for (const x of [-0.38, 0, 0.38]) {
        const r = Math.sqrt(1.12 ** 2 - x ** 2)
        const ridge = new TorusGeometry(r, x ? 0.047 : 0.085, 8, 28, Math.PI)
        ridge.rotateY(Math.PI / 2).scale(1, 0.86, 1.04).translate(x, 0, 0)
        add(ridge, x ? shell : trim)
      }
    }),
  halo: (_s, c, rig) =>
    item('head', (add) => {
      const { y, z, radius, tilt } = haloFit(rig)
      // A rolled gold channel around a luminous filament. Give the silhouette
      // its own polished edges instead of drawing a second transparent shell.
      const rim = metal(c?.material ?? '#efa83c', 0.29)
      const light = new MeshPhysicalMaterial({
        color: c?.trim ?? '#fff4ba', emissive: c?.accent ?? '#ffbf42',
        emissiveIntensity: 1.5, roughness: 0.25, clearcoat: 0.6,
      })
      const place = (geo: BufferGeometry) => geo.rotateX(tilt).translate(0, y, z)
      const segments = loftDetail() < 1 ? 48 : 64
      const band = new LatheGeometry([
        new Vector2(radius - 0.08, -0.09), new Vector2(radius + 0.06, -0.09),
        new Vector2(radius + 0.1, -0.065), new Vector2(radius + 0.08, -0.036),
        new Vector2(radius + 0.08, 0.036), new Vector2(radius + 0.1, 0.065),
        new Vector2(radius + 0.06, 0.09), new Vector2(radius - 0.08, 0.09),
        new Vector2(radius - 0.1, 0.05), new Vector2(radius - 0.1, -0.05),
        new Vector2(radius - 0.08, -0.09),
      ], segments)
      const bands = [place(band)]
      const inlay = [
        place(new TorusGeometry(radius + 0.085, 0.042, 6, segments).rotateX(Math.PI / 2)),
        place(new TorusGeometry(radius - 0.21, 0.035, 6, segments).rotateX(Math.PI / 2)),
      ]
      // Four little diamond settings bridge the two rings.
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2
        const setting = (r: number, depth: number) => place(new SphereGeometry(1, 4, 2)
          .scale(r, r * 1.26, depth).translate(0, 0, radius).rotateY(a))
        bands.push(setting(0.21, 0.27))
        inlay.push(setting(0.13, 0.31))
      }
      add(mergeGeometries(bands), rim).castShadow = false
      add(mergeGeometries(inlay), light).castShadow = false
    }),
  beanie: (_s, c) =>
    item('head', (add) => {
      // Shallow gathered folds on the crown, tighter ribs on the folded cuff.
      // Start the lathe seam at the back. The knit stays a single mesh per colour.
      const knit = (points: [number, number][], ribs: number, depth: number) => {
        const geo = new LatheGeometry(points.map(([r, h]) => new Vector2(r, h)), ribs * 4, Math.PI)
        const p = geo.attributes.position
        for (let i = 0; i < p.count; i++) {
          const angle = Math.atan2(p.getX(i), p.getZ(i))
          const gather = 1 + depth * Math.cos(angle * ribs + p.getY(i) * 1.5)
          p.setXYZ(i, p.getX(i) * gather, p.getY(i), p.getZ(i) * gather - 0.14 * Math.max(0, p.getY(i) - 0.4))
        }
        geo.computeVertexNormals()
        return geo
      }
      add(knit([[1.06, 0.05], [1.12, 0.34], [1.08, 0.56], [0.94, 0.82], [0.69, 1.05], [0.36, 1.19], [0, 1.22]], 12, 0.025),
        workedSurface(new MeshPhysicalMaterial({ color: c?.material ?? '#2f7ff0', roughness: 0.92 }), 'knit'))
      add(knit([[1, 0.1], [1.06, -0.04], [1.18, -0.04], [1.23, 0.04], [1.23, 0.28], [1.19, 0.35], [1.09, 0.38], [1, 0.33]], 32, 0.018),
        felt(c ? darker(c.material, 0.3) : '#1c4fb8'))
      const pom = new SphereGeometry(0.32, 24, 16)
      const p = pom.attributes.position
      const v = new Vector3()
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i)
        v.multiplyScalar(1 + 0.12 * Math.sin(36 * v.x) * Math.cos(40 * v.y) * Math.cos(35 * v.z))
        p.setXYZ(i, v.x, v.y + 1.42, v.z - 0.16)
      }
      pom.computeVertexNormals()
      add(pom, felt(c?.trim ?? '#e4f2ff'))
    }),
  bow: (_s, c, rig) =>
    item('head', (add) => {
      const ribbon = felt(c?.material ?? '#ff5a8a')
      const seat = rig?.sockets.get('head')
      const height = seat?.at && rig?.wear ? (rig.wear.head.top - seat.at.y) / seat.radius : 0.35
      // Gather each loop into the knot, flaring out to a rolled, hollow return.
      // Tilt the whole ribbon together and pin the knot just forward of the feelers.
      const pin = (g: BufferGeometry) => g.rotateZ(-0.22).translate(0.36, height + 0.105, 0.56)
      for (const side of [1, -1]) {
        const loop = new LatheGeometry([
          new Vector2(0.08, 0), new Vector2(0.2, 0.22), new Vector2(0.39, 0.54),
          new Vector2(0.43, 0.76), new Vector2(0.38, 0.84), new Vector2(0.3, 0.8),
          new Vector2(0.24, 0.63), new Vector2(0, 0.14),
        ], 24)
        const p = loop.attributes.position
        for (let i = 0; i < p.count; i++) {
          const r = p.getY(i)
          const fold = 1 - 0.58 * Math.exp(-95 * p.getX(i) ** 2) * (1 - r)
          p.setXYZ(i, p.getX(i), r, p.getZ(i) * 0.6 * fold)
        }
        loop.computeVertexNormals()
        add(pin(loop.rotateZ(-side * 1.35)), ribbon)
      }
      add(pin(new SphereGeometry(0.225, 16, 12).scale(0.88, 1.14, 1.06)), felt(c?.trim ?? '#d42561'))
    }),
  headset: (socket, c, rig) =>
    item('ears', (add) => {
      const dark = gloss(c ? darker(c.material, 0.35) : '#1c2430')
      const pad = felt(c ? darker(c.material, 0.62) : '#101822')
      const trim = metal(c?.trim ?? '#86a9bf', 0.34)
      const light = new MeshPhysicalMaterial({ color: c?.accent ?? '#22d3ee', emissive: c?.accent ?? '#22d3ee', emissiveIntensity: 0.65, roughness: 0.4 })
      const behind = headOccupied(rig)
      const rise = socket?.rise && socket.radius ? socket.rise / socket.radius : 1
      const band = new TorusGeometry(1.09, 0.065, 10, 36, Math.PI)
      band.scale(1, behind ? 1 : Math.max(0.6, rise + 0.12) / 1.09, 1.65)
      if (behind) band.rotateX(-Math.PI / 2 - 0.18)
      add(band, dark)
      // Padded oval ear seals, stepped cups and inset dials. Reuse each finish
      // across both sides so the socket batcher can draw the pair together.
      for (const side of [1, -1]) {
        const ring = (r: number, tube: number, x: number) =>
          new TorusGeometry(r, tube, 8, 24).rotateY(Math.PI / 2).scale(1, 1.12, 1).translate(side * x, 0, 0)
        add(ring(0.23, 0.087, 1.018), pad)
        const cup = new LatheGeometry([
          new Vector2(0, 1.055), new Vector2(0.26, 1.055), new Vector2(0.29, 1.09),
          new Vector2(0.28, 1.19), new Vector2(0.23, 1.25), new Vector2(0.16, 1.26),
          new Vector2(0.13, 1.24), new Vector2(0.1, 1.27), new Vector2(0, 1.28),
        ], 24)
        add(cup.rotateZ(-side * Math.PI / 2).scale(1, 1.12, 1), dark)
        add(ring(0.28, 0.018, 1.17), trim)
        add(ring(0.19, 0.027, 1.26), light)
      }
      const head = rig?.wear?.head
      const mic = new Vector3(0.58, -0.4, 1.04)
      if (socket?.at && head) {
        const shell = head.loft
        const point = shell.point(shell.sAt(head.mouthY + 0.025), 0.89)
        mic.copy(point).sub(socket.at).divideScalar(socket.radius)
        mic.z += 0.18
      }
      const arm = new CatmullRomCurve3([
        new Vector3(1.17, -0.12, 0.15), new Vector3(1.12, mic.y * 0.8, mic.z * 0.54),
        new Vector3(0.91, mic.y, mic.z * 0.88), mic,
      ])
      add(new TubeGeometry(arm, 16, 0.028, 8), trim)
      add(new SphereGeometry(0.092, 16, 10).scale(1.5, 1, 1).translate(mic.x, mic.y, mic.z), pad)
      add(new TorusGeometry(0.09, 0.012, 6, 16).rotateY(Math.PI / 2).translate(mic.x + 0.04, mic.y, mic.z), light)
    }),
  visor: (_s, c, rig) =>
    item('face', (add) => {
      const accentHex = c?.accent ?? '#32ddf2'
      const glassMat = visorGlassMaterial(accentHex)
      const edgeMat = visorEdgeMaterial(accentHex)
      const frameMat = new MeshPhysicalMaterial({
        color: new Color(c ? darker(c.material, 0.28) : '#1f2733'),
        metalness: 0.35,
        roughness: 0.34,
        clearcoat: 0.35,
        clearcoatRoughness: 0.26,
      })
      const trimMat = new MeshPhysicalMaterial({
        color: new Color(c?.trim ?? '#92b6cc'),
        metalness: 0.88,
        roughness: 0.18,
        clearcoat: 0.45,
        clearcoatRoughness: 0.15,
      })
      const padMat = new MeshPhysicalMaterial({ color: new Color('#141820'), roughness: 0.88, metalness: 0 })
      const ledMat = new MeshPhysicalMaterial({ color: new Color(accentHex), emissive: new Color(accentHex), emissiveIntensity: 0.85, roughness: 0.25 })

      const layout = visorLayout(rig)
      const uScale = Math.min(1.08, Math.max(0.75, layout.halfH / 0.36))

      const topY = (u: number) => {
        const au = Math.abs(u)
        return layout.y + layout.halfH * (1 - 0.14 * au * au - 0.12 * Math.pow(au, 4))
      }
      const botY = (u: number) => {
        const au = Math.abs(u)
        return layout.y - layout.halfH * (1 - 0.18 * Math.exp(-Math.pow(au / 0.24, 2)) - 0.28 * Math.pow(au, 3))
      }
      const camber = (v: number) => layout.halfH * 0.14 * (1 - v * v) + layout.halfH * 0.07 * v
      const shieldPos = (u: number, v: number) => {
        const t = u * layout.sweep
        const py = botY(u) + ((v + 1) / 2) * (topY(u) - botY(u))
        return new Vector3(Math.sin(t) * layout.a, py, layout.cz + Math.cos(t) * layout.b + camber(v))
      }
      const shieldOut = (u: number) => {
        const t = u * layout.sweep
        return new Vector3(layout.b * Math.sin(t), 0, layout.a * Math.cos(t)).normalize()
      }

      // 1. Compound-curved contoured clear shield lens.
      const cols = 64
      const rows = 20
      const verts: number[] = []
      const uvs: number[] = []
      const indices: number[] = []
      for (let j = 0; j <= rows; j++) {
        const v = -1 + (2 * j) / rows
        for (let i = 0; i <= cols; i++) {
          const u = -1 + (2 * i) / cols
          const p = shieldPos(u, v)
          verts.push(p.x, p.y, p.z)
          uvs.push(i / cols, j / rows)
        }
      }
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const a = j * (cols + 1) + i
          const b = a + 1
          const cIdx = a + cols + 1
          const d = cIdx + 1
          indices.push(a, b, cIdx, b, d, cIdx)
        }
      }
      const lensGeo = new BufferGeometry()
      lensGeo.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3))
      lensGeo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
      lensGeo.setIndex(indices)
      lensGeo.computeVertexNormals()
      const lensMesh = add(lensGeo, glassMat)
      lensMesh.castShadow = false
      lensMesh.receiveShadow = false
      lensMesh.renderOrder = 2

      // 2. Polished chamfered lower cut-glass edge rim catching internal reflections.
      const edgeFrames: SweepFrame[] = []
      for (let i = 0; i <= 48; i++) {
        const u = -1 + (2 * i) / 48
        edgeFrames.push({ pos: shieldPos(u, -1), right: shieldOut(u), up: new Vector3(0, 1, 0), sx: uScale, sy: uScale })
      }
      const edgeGeo = sweepProfile(edgeFrames, [
        [0.02, -0.008],
        [0.02, 0.008],
        [0.004, 0.018],
        [-0.018, 0.012],
        [-0.018, -0.012],
        [0.004, -0.018],
      ])
      const edgeMesh = add(edgeGeo, edgeMat)
      edgeMesh.castShadow = false
      edgeMesh.receiveShadow = false
      edgeMesh.renderOrder = 1

      // 3. Sculpted chamfered brow chassis, inner forehead cushion, metallic trim inlay and clasp.
      const browFrames = (u0: number, u1: number, steps: number, syAt: (u: number) => number): SweepFrame[] => {
        const out: SweepFrame[] = []
        for (let i = 0; i <= steps; i++) {
          const u = u0 + ((u1 - u0) * i) / steps
          out.push({ pos: shieldPos(u, 1), right: shieldOut(u), up: new Vector3(0, 1, 0), sx: uScale, sy: uScale * syAt(u) })
        }
        return out
      }
      add(
        sweepProfile(
          browFrames(-1.005, 1.005, 44, (u) => 1 + 0.14 * Math.exp(-Math.pow(u / 0.16, 2)) - 0.1 * Math.pow(Math.abs(u), 3)),
          [
            [0.042, -0.016],
            [0.042, 0.026],
            [0.02, 0.056],
            [-0.024, 0.056],
            [-0.046, 0.032],
            [-0.046, -0.022],
            [-0.018, -0.026],
            [0.024, -0.024],
          ],
        ),
        frameMat,
      )
      add(
        sweepProfile(browFrames(-0.88, 0.88, 32, () => 1), [
          [-0.04, -0.016],
          [-0.04, 0.026],
          [-0.056, 0.028],
          [-0.068, 0.012],
          [-0.068, -0.01],
          [-0.054, -0.02],
        ]),
        padMat,
      )
      add(
        sweepProfile(browFrames(-0.95, 0.95, 40, () => 1), [
          [0.047, 0.018],
          [0.047, 0.03],
          [0.024, 0.054],
          [0.012, 0.046],
          [0.034, 0.022],
        ]),
        trimMat,
      )
      add(
        sweepProfile(
          browFrames(-0.14, 0.14, 10, (u) => 1 + 0.25 * Math.cos((u / 0.14) * (Math.PI / 2))),
          [
            [0.052, -0.02],
            [0.052, 0.028],
            [0.026, 0.06],
            [-0.016, 0.06],
            [-0.026, 0.042],
            [0.028, -0.022],
          ],
        ),
        trimMat,
      )

      // 4 & 5. Temple pods, hinge barrels, micro-optic slits and shell-hugging temple arms.
      for (const side of [-1, 1] as const) {
        const t = side * layout.sweep
        const out = shieldOut(side)
        const toRear = new Vector3(side * layout.a * Math.cos(t), 0, -side * layout.b * Math.sin(t)).normalize()
        const podFrames = (vStart: number, vEnd: number, steps: number, scale: (s: number) => [number, number]): SweepFrame[] => {
          const list: SweepFrame[] = []
          for (let i = 0; i <= steps; i++) {
            const frac = i / steps
            const v = vStart + (vEnd - vStart) * frac
            const vc = Math.max(-1, Math.min(1, v))
            const pos = shieldPos(side, vc)
            if (v !== vc) pos.y += (v - vc) * layout.halfH * 0.45
            const [sx, sy] = scale(frac)
            list.push({ pos, right: out, up: toRear, sx: uScale * sx, sy: uScale * sy })
          }
          return list
        }
        add(
          sweepProfile(
            podFrames(-0.98, 1.04, 8, (s) => [0.84 + 0.16 * Math.sin(s * Math.PI), 0.72 + 0.28 * Math.sin(s * Math.PI)]),
            [
              [0.056, -0.025],
              [0.056, 0.092],
              [0.032, 0.125],
              [-0.03, 0.125],
              [-0.048, 0.095],
              [-0.048, -0.045],
              [-0.018, -0.055],
              [0.034, -0.046],
            ],
          ),
          frameMat,
        )
        add(
          sweepProfile(
            podFrames(-0.55, 0.72, 6, () => [1, 1]),
            [
              [0.032, 0.104],
              [0.032, 0.136],
              [0.012, 0.152],
              [-0.012, 0.152],
              [-0.028, 0.136],
              [-0.028, 0.104],
              [0.002, 0.096],
            ],
          ),
          trimMat,
        )
        const podMid = shieldPos(side, 0.14)
        const ledMesh = add(
          sweepProfile(
            [
              { pos: podMid.clone().addScaledVector(toRear, 0.01 * uScale), right: out, up: new Vector3(0, 1, 0), sx: uScale, sy: uScale },
              { pos: podMid.clone().addScaledVector(toRear, 0.08 * uScale), right: out, up: new Vector3(0, 1, 0), sx: uScale, sy: uScale },
            ],
            [
              [0.061, -0.011],
              [0.061, 0.011],
              [0.046, 0.013],
              [0.046, -0.013],
            ],
          ),
          ledMat,
        )
        ledMesh.castShadow = false

        const podRear = shieldPos(side, 0.18).addScaledVector(toRear, 0.12 * uScale)
        const armFrames: SweepFrame[] = []
        if (layout.head && layout.faceAt && layout.radius) {
          const r = layout.radius
          const faceAt = layout.faceAt
          const head = layout.head
          const local = (p: Vector3) => p.clone().sub(faceAt).divideScalar(r)
          const thetaPod = Math.atan2(podRear.z - layout.cz, Math.abs(podRear.x))
          const thetaEnd = layout.isCrab ? Math.max(0.41, thetaPod - 0.24) : -0.34
          const thetaStart = Math.max(thetaEnd + 0.06, thetaPod - 0.05)
          const drop = (layout.isCrab ? 0.08 : 0.16) * layout.halfH
          const shellAt = (u: number, offset: number) => {
            const th0 = thetaStart + (thetaEnd - thetaStart) * u
            const th = side === 1 ? th0 : Math.PI - th0
            const armY = podRear.y - u * drop
            const s = head.loft.sAt(faceAt.y + armY * r)
            const pt = local(head.loft.point(s, th))
            const n = head.loft.normal(s, th)
            const nOut = new Vector3(n.x, 0, n.z).normalize()
            return { pos: pt.addScaledVector(nOut, offset), out: nOut }
          }
          const delta = podRear.clone().sub(shellAt(0, 0.024 * uScale).pos)
          for (let i = 0; i <= 16; i++) {
            const u = i / 16
            const { pos, out: nOut } = shellAt(u, (0.024 - 0.006 * u) * uScale)
            pos.addScaledVector(delta, Math.pow(1 - u, 2.2))
            armFrames.push({ pos, right: nOut, up: new Vector3(0, 1, 0), sx: uScale * (1 - 0.15 * u), sy: uScale * (1 - 0.34 * u) })
          }
        } else {
          for (let i = 0; i <= 10; i++) {
            const u = i / 10
            const ang = t + side * u * 0.45
            const pos = new Vector3(Math.sin(ang) * layout.a, podRear.y - u * 0.08 * layout.halfH, layout.cz + Math.cos(ang) * layout.b)
            if (i === 0) pos.copy(podRear)
            const nOut = new Vector3(layout.b * Math.sin(ang), 0, layout.a * Math.cos(ang)).normalize()
            armFrames.push({ pos, right: nOut, up: new Vector3(0, 1, 0), sx: uScale * (1 - 0.15 * u), sy: uScale * (1 - 0.34 * u) })
          }
        }
        add(
          sweepProfile(armFrames, [
            [0.022, -0.044],
            [0.022, 0.044],
            [0.006, 0.054],
            [-0.018, 0.044],
            [-0.018, -0.044],
            [0.006, -0.054],
          ]),
          frameMat,
        )
        if (armFrames.length >= 9) {
          add(
            sweepProfile(armFrames.slice(1, 9), [
              [0.027, -0.015],
              [0.027, 0.015],
              [0.015, 0.02],
              [0.015, -0.02],
            ]),
            trimMat,
          )
          add(
            sweepProfile(armFrames.slice(Math.max(1, armFrames.length - 7)), [
              [0.026, -0.046],
              [0.026, 0.046],
              [0.006, 0.058],
              [-0.022, 0.044],
              [-0.022, -0.044],
              [0.006, -0.058],
            ]),
            padMat,
          )
        }
      }
    }),
  reading_glasses: (_s, c, rig) => glasses(rig, c, 'wire'),
  sunglasses: (_s, c, rig) => glasses(rig, c, 'dark'),
  tortoise_glasses: (_s, c, rig) => glasses(rig, c, 'acetate'),
  sun_hat: (_s, c, rig) => brimHat(rig, c, false),
  bucket_hat: (_s, c, rig) => brimHat(rig, c, true),
  headset_mic: (socket, c, rig) =>
    item('ears', (add) => {
      // A thin band over the crown (or behind the head if a hat is worn), a small ear piece on one
      // side and a fine boom that curves round the cheek to a mic just off the corner of the mouth.
      const dark = gloss(c?.material ?? '#22252c')
      const steel = metal(c?.trim ?? '#a9aeb7', 0.3)
      const band = new TorusGeometry(1.04, 0.03, 8, 48, Math.PI)
      if (headOccupied(rig)) {
        band.rotateX(-Math.PI / 2)
        band.scale(1, 1, 1.08)
        band.rotateX(-0.18)
      } else {
        band.scale(1, ((socket?.rise ?? socket?.radius ?? 1) / (socket?.radius ?? 1)) * 1.06, 1)
      }
      add(band, steel)
      for (const side of [1, -1]) {
        const pad = new CylinderGeometry(side > 0 ? 0.2 : 0.12, side > 0 ? 0.2 : 0.12, 0.1, 20)
        pad.rotateZ(Math.PI / 2)
        pad.translate(side * 1.05, 0, 0)
        add(pad, dark)
      }
      const boom = new CatmullRomCurve3([new Vector3(1.1, -0.02, 0.06), new Vector3(1.08, -0.3, 0.45), new Vector3(0.82, -0.48, 0.82), new Vector3(0.5, -0.52, 1.0)])
      add(new TubeGeometry(boom, 32, 0.022, 8, false), steel)
      const mic = new SphereGeometry(0.075, 14, 10)
      mic.scale(1.3, 1, 1)
      mic.translate(0.46, -0.52, 1.02)
      add(mic, dark)
      const led = new SphereGeometry(0.03, 10, 8)
      led.translate(1.15, 0.06, 0.08)
      add(led, new MeshPhysicalMaterial({ color: new Color(c?.accent ?? '#ffcf2e'), emissive: new Color(c?.accent ?? '#ffcf2e'), emissiveIntensity: 1.2, roughness: 0.3 }))
    }),
  cap: (_s, c, rig) =>
    item('head', (add) => {
      const fit = brimFit(rig)
      const canvas = felt(c?.material ?? '#1f2a44')
      const seam = felt(c ? darker(c.material, 0.38) : '#141c30')
      const bill = felt(c?.trim ?? '#1f2a44')
      bill.side = 2
      add(fit(new SphereGeometry(1.1, 48, 18, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.9, 1)), canvas)
      for (let i = 0; i < 6; i++) {
        const line = new TorusGeometry(1.103, 0.016, 6, 24, Math.PI / 2)
        add(fit(line.scale(1, 0.9, 1).rotateY(i * Math.PI / 3)), seam)
      }
      add(new SphereGeometry(0.11, 14, 10).scale(1, 0.55, 1).translate(0, 0.99, 0), seam)
      add(fit(new TorusGeometry(1.09, 0.043, 8, 48).rotateX(Math.PI / 2).translate(0, 0.025, 0)), canvas)

      // Sweep the bill from the crown to a rounded lip. The piping and inset
      // stitch line follow the bend across its full width.
      const billAt = (angle: number, t: number) => {
        const x = Math.sin(angle)
        const z = Math.cos(angle)
        return new Vector3(x * (0.98 + 0.12 * t), 0.11 - t * (0.045 + 0.09 * x * x),
          Math.sqrt(1.12 - (0.98 * x) ** 2) * (1 - t) + (0.65 + 1.18 * z) * t)
      }
      const surface = new PlaneGeometry(1, 1, 40, 6)
      const pos = surface.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const p = billAt(pos.getX(i) * Math.PI, 0.5 - pos.getY(i))
        pos.setXYZ(i, p.x, p.y, p.z)
      }
      add(fit(surface), bill)
      for (const t of [1, 0.81]) {
        const line = Array.from({ length: 41 }, (_, i) => billAt((i / 40 - 0.5) * Math.PI, t))
        add(fit(new TubeGeometry(new CatmullRomCurve3(line), 48, t === 1 ? 0.038 : 0.012, 8)), bill)
      }
      if (c) {
        // Project the entire patch and its welt onto the dome, including its lower edge.
        const patch = (geo: BufferGeometry) => {
          const p = geo.attributes.position
          for (let i = 0; i < p.count; i++) {
            const x = p.getX(i)
            const y = p.getY(i) + 0.46
            p.setXYZ(i, x, y, p.getZ(i) + Math.sqrt(1.1 ** 2 - x * x - (y / 0.9) ** 2) + 0.016)
          }
          return fit(geo)
        }
        add(patch(new RingGeometry(0, 0.234, 32, 6)), felt(c.accent))
        add(patch(new TorusGeometry(0.237, 0.02, 6, 32)), seam)
      }
    }),
  flower_crown: (_s, c) =>
    item('head', (add) => {
      // A woven vine round the crown with blooms all the way round and small leaves between.
      const vine = cloth(c?.trim ?? '#5b8a3c')
      const ring = new TorusGeometry(1.08, 0.07, 8, 64)
      ring.rotateX(Math.PI / 2)
      ring.translate(0, 0.12, 0)
      add(ring, vine)
      const petals = [c?.material ?? '#ff8fb1', c?.accent ?? '#fff2a8']
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + 0.2
        const big = i % 3 === 0
        const at = new Vector3(Math.cos(a) * 1.12, 0.2 + (i % 2) * 0.04, Math.sin(a) * 1.12)
        const out = new Vector3(Math.cos(a), 0.7, Math.sin(a)).normalize()
        const size = big ? 0.42 : 0.32
        const petal = gloss(petals[i % 2])
        petal.clearcoat = 0.2
        petal.roughness = 0.6
        for (let k = 0; k < 5; k++) {
          const t = (k / 5) * Math.PI * 2
          const leaf = new SphereGeometry(size * 0.6, 12, 8)
          leaf.scale(1, 0.32, 0.62)
          leaf.translate(size * 0.62, 0, 0)
          leaf.rotateY(t)
          leaf.lookAt(out)
          // lookAt turns +Z to `out`; tip the petal disc to face along it.
          leaf.translate(at.x, at.y, at.z)
          add(leaf, petal)
        }
        const heart = new SphereGeometry(size * 0.32, 12, 10)
        heart.translate(at.x + out.x * 0.04, at.y + out.y * 0.04, at.z + out.z * 0.04)
        add(heart, gloss(c ? c.trim : '#f5b93a'))
        const leafA = new SphereGeometry(0.2, 10, 8)
        leafA.scale(1, 0.25, 0.45)
        const b = a + Math.PI / 9
        leafA.rotateY(-b)
        leafA.translate(Math.cos(b) * 1.16, 0.12, Math.sin(b) * 1.16)
        add(leafA, vine)
      }
    }),
  pilgrim_hat: (_s, c) =>
    item('head', (add) => {
      // A tall black felt capotain: a crown that tapers to a flat top, a wide flat brim, a band
      // round the base of the crown and a big square buckle on the front.
      const black = felt(c?.material ?? '#24211f')
      black.side = 2
      const crown = new CylinderGeometry(0.86, 1.04, 1.55, 48, 1, true)
      crown.translate(0, 0.76, 0)
      add(crown, black)
      const lid = new CylinderGeometry(0.86, 0.86, 0.04, 48)
      lid.translate(0, 1.52, 0)
      add(lid, black)
      const lidEdge = new TorusGeometry(0.86, 0.03, 8, 48)
      lidEdge.rotateX(Math.PI / 2)
      lidEdge.translate(0, 1.53, 0)
      add(lidEdge, black)
      for (const y of [0.03, -0.03]) {
        const brim = new CylinderGeometry(1.02, 2.0, 0.0001, 64, 1, true)
        brim.translate(0, y, 0)
        add(brim, black)
      }
      const lip = new TorusGeometry(2.0, 0.04, 8, 72)
      lip.rotateX(Math.PI / 2)
      add(lip, black)
      const bandMat = felt(c ? darker(c.material, 0.5) : '#0e0d0c')
      bandMat.side = 2
      const band = new CylinderGeometry(1.0, 1.05, 0.34, 48, 1, true)
      band.translate(0, 0.22, 0)
      add(band, bandMat)
      const gold = metal(c?.trim ?? '#d8a640', 0.3)
      const w = 0.46
      const h = 0.4
      const bar = 0.09
      for (const [bw, bh, x, y] of [[w + bar, bar, 0, h / 2], [w + bar, bar, 0, -h / 2], [bar, h + bar, w / 2, 0], [bar, h + bar, -w / 2, 0]]) {
        const part = new BoxGeometry(bw, bh, 0.05)
        part.translate(x, 0.22 + y, 1.07)
        add(part, gold)
      }
    }),
  turkey_hat: (_s, c) =>
    item('head', (add) => {
      // A brown feathered cap with a turkey's head and neck rising off the front: an orange beak,
      // a red wattle and snood, two round eyes. A fan of three feathers stands up behind.
      const brown = felt(c?.material ?? '#6b4126')
      const dome = new SphereGeometry(1.1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2)
      dome.scale(1, 0.9, 1)
      add(dome, brown)
      const cuff = new TorusGeometry(1.08, 0.13, 12, 40)
      cuff.rotateX(Math.PI / 2)
      cuff.translate(0, 0.06, 0)
      add(cuff, felt(c ? darker(c.material, 0.3) : '#4a2c18'))
      const red = gloss(c?.accent ?? '#c8283a')
      red.clearcoat = 0.3
      red.roughness = 0.55
      // The neck curves up and forward from the top of the cap.
      const neck = new TubeGeometry(new CatmullRomCurve3([new Vector3(0, 0.6, 0.45), new Vector3(0, 1.0, 0.7), new Vector3(0, 1.3, 0.95)]), 24, 0.26, 16, false)
      add(neck, brown)
      const head = new SphereGeometry(0.42, 24, 18)
      head.scale(0.92, 0.95, 1.05)
      head.translate(0, 1.42, 1.05)
      add(head, red)
      const beak = new ConeGeometry(0.13, 0.36, 16)
      beak.rotateX(Math.PI / 2)
      beak.translate(0, 1.38, 1.6)
      add(beak, gloss(c?.trim ?? '#f2a23a'))
      const wattle = new SphereGeometry(0.13, 14, 10)
      wattle.scale(0.8, 2.1, 0.8)
      wattle.translate(0, 1.06, 1.36)
      add(wattle, red)
      const snood = new SphereGeometry(0.065, 10, 8)
      snood.scale(1, 2.8, 1)
      snood.rotateX(0.5)
      snood.translate(0.06, 1.36, 1.52)
      add(snood, red)
      for (const s of [1, -1]) {
        const white = new SphereGeometry(0.11, 14, 12)
        white.translate(s * 0.2, 1.56, 1.38)
        add(white, gloss('#f8f4ea'))
        const pupil = new SphereGeometry(0.06, 12, 10)
        pupil.translate(s * 0.21, 1.57, 1.47)
        add(pupil, gloss('#141210'))
      }
      // Three tail feathers standing up at the back of the cap, banded like the suit's fan.
      for (const [a, len] of [[-0.45, 0.95], [0, 1.1], [0.45, 0.95]]) {
        for (const [tone, k, dz] of [[c?.accent ?? '#c8283a', 1, 0], [c?.trim ?? '#f2a23a', 0.78, 0.015], [c?.material ?? '#6b4126', 0.55, 0.03]] as const) {
          const f = new SphereGeometry(1, 16, 10)
          f.scale(0.2 * k + 0.04, (len * k) / 2, 0.035)
          f.translate(0, (len * k) / 2, -dz)
          f.rotateX(-0.35)
          f.rotateZ(a)
          f.translate(0, 0.55, -0.85)
          add(f, felt(tone))
        }
      }
    }),
  diving_helmet: (_s, c, rig) =>
    item('face', (add) => {
      // A round brass helmet over the whole head: a big front porthole with a bolted rim and a
      // guard grille, small side ports, a valve on top. Sized from the head round the eyes.
      const fit = (rig && visorFit(rig)) || VISOR_FALLBACK
      const face = rig?.sockets.get('face')
      const head = rig?.wear?.head
      const r = face?.radius ?? 1
      const top = face?.at && head ? (head.top - face.at.y) / r : 1.2
      const crab = rig?.wear?.race === 'crab'
      const cy = fit.y + 0.1
      const R = Math.min(Math.max(fit.a, fit.b, crab ? 0 : top - cy) + 0.32, 2.6)
      const cz = fit.cz + 0.05
      const brass = metal(c?.material ?? '#c08a3e', 0.32)
      const copper = metal(c?.trim ?? '#9a5a2e', 0.36)
      const hole = 0.62
      // The shell, with its pole forward so the porthole is a clean round opening.
      const shell = new SphereGeometry(R, 48, 32, 0, Math.PI * 2, hole, Math.PI - hole)
      shell.rotateX(Math.PI / 2)
      shell.translate(0, cy, cz)
      brass.side = 2
      add(shell, brass)
      const glass = new MeshPhysicalMaterial({ color: new Color(c?.accent ?? '#bfe7f0'), roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.16, side: 2, depthWrite: false })
      const pane = new SphereGeometry(R * 0.995, 32, 8, 0, Math.PI * 2, 0, hole)
      pane.rotateX(Math.PI / 2)
      pane.translate(0, cy, cz)
      add(pane, glass).castShadow = false
      const rimR = Math.sin(hole) * R
      const rimZ = cz + Math.cos(hole) * R
      const rim = new TorusGeometry(rimR, 0.07, 12, 48)
      rim.translate(0, cy, rimZ)
      add(rim, copper)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        const bolt = new SphereGeometry(0.05, 10, 8)
        bolt.translate(Math.cos(a) * rimR, cy + Math.sin(a) * rimR, rimZ + 0.06)
        add(bolt, brass)
      }
      // Guard grille: three bars across the porthole.
      for (const dy of [-0.4, 0, 0.4]) {
        const half = Math.sqrt(Math.max(0, 1 - dy * dy)) * rimR
        const bar = new CylinderGeometry(0.025, 0.025, half * 2, 8)
        bar.rotateZ(Math.PI / 2)
        bar.translate(0, cy + dy * rimR, rimZ + 0.03)
        add(bar, copper)
      }
      for (const side of [-1, 1]) {
        const port = new TorusGeometry(R * 0.22, 0.05, 10, 32)
        port.rotateY(Math.PI / 2)
        port.translate(side * R * 0.97, cy + 0.05, cz + 0.1)
        add(port, copper)
        const disc = new CylinderGeometry(R * 0.21, R * 0.21, 0.02, 24)
        disc.rotateZ(Math.PI / 2)
        disc.translate(side * R * 0.99, cy + 0.05, cz + 0.1)
        add(disc, gloss(c?.accent ? darker(c.accent, 0.5) : '#3d6b75'))
      }
      const valve = new CylinderGeometry(0.12, 0.16, 0.26, 16)
      valve.translate(0, cy + R + 0.08, cz - 0.1)
      add(valve, copper)
      const cap = new SphereGeometry(0.15, 14, 10)
      cap.translate(0, cy + R + 0.24, cz - 0.1)
      add(cap, brass)
      // The air hose fitting at the back.
      const fitting = new CylinderGeometry(0.14, 0.14, 0.3, 16)
      fitting.rotateX(Math.PI / 2)
      fitting.translate(0, cy + 0.2, cz - R - 0.08)
      add(fitting, copper)
    }),
  sweatband: (_s, c, rig) =>
    item('face', (add) => {
      // A soft rolled band wound round the head on a slant: just over the brows in front, lower
      // round the back of the head, as a real one sits. Built on the head's own surface, pushed
      // straight out, so it hugs every head shape.
      const face = rig?.sockets.get('face')
      const head = rig?.wear?.head
      if (!face?.at || !head) return
      const r = face.radius
      const local = (p: Vector3) => p.clone().sub(face.at!).divideScalar(r)
      const h = Math.min(0.085, (head.top - head.eyeY) * 0.34)
      const front = Math.min(head.eyeY + head.eyeRadius * 1.5 + h / 2, head.top - h * 0.75)
      const back = Math.max(head.eyeY, front - h * 1.6)
      const cols = 72
      const rows = 9
      const at = (theta: number, t: number, lift: number) => {
        // theta = PI/2 faces forward.
        const forward = Math.sin(theta)
        const y = back + (front - back) * (0.5 + 0.5 * forward) + (t - 0.5) * h
        const s = head.loft.sAt(y)
        const k = head.loft.key(s)
        const p = head.loft.point(s, theta)
        const out = new Vector3(p.x - (k.x ?? 0), 0, p.z - (k.z ?? 0)).normalize()
        return p.addScaledVector(out, lift)
      }
      // The roll: thickest across the middle, rounding into the head at both edges.
      const roll = (t: number) => 0.006 + 0.03 * Math.sqrt(Math.max(0, Math.sin(Math.PI * t)))
      const band = (thick: (t: number) => number, t0: number, t1: number, colour: string, extra = 0) => {
        const verts: number[] = []
        const index: number[] = []
        for (let j = 0; j <= rows; j++) {
          const t = t0 + (t1 - t0) * (j / rows)
          for (let i = 0; i < cols; i++) {
            const theta = (i / cols) * Math.PI * 2
            const q = local(at(theta, t, thick(t) + extra))
            verts.push(q.x, q.y, q.z)
          }
        }
        for (let j = 0; j < rows; j++) {
          for (let i = 0; i < cols; i++) {
            const a = j * cols + i
            const b = j * cols + ((i + 1) % cols)
            index.push(a, a + cols, b, b, a + cols, b + cols)
          }
        }
        const geo = new BufferGeometry()
        geo.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3))
        geo.setIndex(index)
        geo.computeVertexNormals()
        const mat = cloth(colour)
        mat.side = 2
        add(geo, mat)
      }
      band(roll, 0, 1, c?.material ?? '#ffffff')
      // The stripe rides the crest of the roll.
      band(roll, 0.38, 0.62, c?.trim ?? '#ff3d7f', 0.002)
    }),
}

/**
 * Where the halo floats, in head-socket units: clear above the crown, tipped back a little, and
 * wide enough that both antennae pass well inside the ring wherever they cross its height.
 */
function haloFit(rig: Rig | undefined): { y: number; z: number; radius: number; tilt: number } {
  const fallback = { y: 1.45, z: -0.1, radius: 1.6, tilt: 0.22 }
  const socket = rig?.sockets.get('head')
  const wear = rig?.wear
  if (!socket?.at || !wear) return fallback
  const r = socket.radius
  const top = (wear.head.top - socket.at.y) / r
  // A crab raises its pincers beside the feelers in cheer and flex. Float
  // above the short antenna arch so the ring clears both raised thumbs.
  const y = top + (wear.race === 'crab' ? 1.95 : 1.05)
  const z = wear.race === 'crab' ? -0.35 : -0.1
  const tilt = 0.22
  // Sample the antenna and find where it crosses the ring's (tipped) plane.
  const curve = new CatmullRomCurve3(wear.antenna.path.map((p) => p.clone().sub(socket.at!).divideScalar(r)))
  const normal = new Vector3(0, Math.cos(tilt), Math.sin(tilt))
  const centre = new Vector3(0, y, z)
  let widest = 0
  let prev = curve.getPoint(0)
  let side = prev.clone().sub(centre).dot(normal)
  for (let i = 1; i <= 120; i++) {
    const p = curve.getPoint(i / 120)
    const now = p.clone().sub(centre).dot(normal)
    if (Math.sign(now) !== Math.sign(side)) {
      const cross = prev.clone().lerp(p, side / (side - now))
      widest = Math.max(widest, cross.sub(centre).projectOnPlane(normal).length())
    }
    prev = p
    side = now
  }
  return { y, z, radius: Math.min(Math.max(1.6, widest + 0.7), 2.6), tilt }
}

/** Curved lenses and rims share the same outline. Leave room at the bridge by growing
 * outwards, so closely spaced eyes don't shrink the shades to a pair of tiny goggles. */
function glasses(rig: Rig | undefined, c: GearColours | undefined, style: 'wire' | 'dark' | 'acetate'): SocketGear {
  const dark = style === 'dark'
  const wire = style === 'wire'
  return item('face', (add) => {
    const face = rig?.sockets.get('face')
    const head = rig?.wear?.head
    const frame = wire ? metal(c?.material ?? '#a3acb5', 0.3) : gloss(c?.material ?? (dark ? '#17171a' : '#6a3d1e'))
    const trim = metal(c?.trim ?? '#a3acb5', 0.3)
    const glass = new MeshPhysicalMaterial({
      color: dark ? (c?.accent ?? '#24262c') : (c?.accent ?? '#dfe9ee'),
      roughness: 0.1, metalness: dark ? 0.32 : 0, clearcoat: 1,
      transparent: true, opacity: dark ? 0.96 : 0.14, side: 2, depthWrite: false,
    })
    const thick = wire ? 0.022 : dark ? 0.053 : 0.044
    // Include the creases at the corners of a grin, which can sit well above
    // the mouth line. Leave a little space for the lens projecting forward.
    const mouth = rig?.mesh('mouthLine', 'mouth')?.geometry.getAttribute('restPos')
    let top = head?.mouthY ?? 0
    if (mouth) for (let i = 0; i < mouth.count; i++) top = Math.max(top, mouth.getY(i))
    const floor = face?.at ? (top + 0.012 - face.at.y) / face.radius : -0.5
    const radius = head && face ? head.eyeRadius / face.radius : 0.32
    const bridge: Vector3[] = []
    for (const [tag, side] of [['R', -1], ['L', 1]] as const) {
      const eye = rig?.bones.get(`eyeSocket${tag}`)
      const at = face?.at && rig && eye
        ? rig.restWorldOf(`eye${tag}`).position.clone().sub(face.at).divideScalar(face.radius)
        : new Vector3(side * 0.4, 0, 0)
      // Project the oriented eyelid ellipsoid onto Z. A wide eye is only slightly deeper.
      const depth = eye && rig
        ? new Vector3(0, 0, 1).applyQuaternion(rig.restWorldOf(eye.name).quaternion.clone().invert()).multiply(eye.scale).length()
        : 1
      const ideal = radius * (wire ? 0.96 : 1.02)
      // Split a tight fit between raising the bridge and shortening the lens.
      at.y += Math.max(0, floor + thick + ideal - at.y) * 0.55
      const halfH = Math.min(ideal, at.y - floor - thick)
      const inner = thick + 0.042
      const outer = Math.abs(at.x) + radius * (wire ? 0.99 : Math.max(1.14, eye?.scale.x ?? 1.2))
      const halfW = wire ? Math.min(halfH * 1.08, (outer - inner) / 2) : (outer - inner) / 2
      at.x = side * Math.max(Math.abs(at.x), inner + halfW)
      at.z += radius * 1.14 * depth + 0.035
      // Round wires, soft rectangular acetate, and a broad, tapered brow on the shades.
      const power = wire ? 2 : dark ? 3.6 : 2.7
      const point = (angle: number, radial = 1) => {
        const x = Math.cos(angle)
        const y = Math.sin(angle)
        const scale = radial / Math.pow(Math.abs(x) ** power + Math.abs(y) ** power, 1 / power)
        const u = x * scale
        const v = y * scale
        return new Vector3(
          at.x + side * halfW * u * (1 + (wire ? 0 : 0.075 * v)),
          at.y + halfH * v,
          at.z + 0.035 * (1 - radial ** 2) - (wire ? 0.025 : 0.082) * Math.max(0, u) ** 2,
        )
      }
      const rim = Array.from({ length: 48 }, (_, i) => point(i * Math.PI / 24))
      add(new TubeGeometry(new CatmullRomCurve3(rim, true), 64, thick, 8, true), frame)
      const lens = new RingGeometry(0, 1, 48, 5)
      const pos = lens.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const y = pos.getY(i)
        const p = point(Math.atan2(y, side * x), Math.hypot(x, y))
        pos.setXYZ(i, p.x, p.y, p.z)
      }
      lens.computeVertexNormals()
      add(lens, glass).castShadow = false
      bridge.push(point(Math.PI - 0.22))

      // Turn the temples back outside the lids, then rest on the shell just ahead
      // of the crab's side spines. The lobster has room for a longer hooked end.
      const hinge = point(0.28)
      const crab = rig?.wear?.race === 'crab'
      const back = new Vector3(side, at.y, -0.9)
      if (head && face?.at) {
        const angle = crab ? 0.49 : -0.14
        const row = head.loft.sAt(face.at.y + at.y * face.radius)
        back.copy(head.loft.point(row, side > 0 ? angle : Math.PI - angle)).sub(face.at).divideScalar(face.radius)
      }
      const elbow = Math.max(Math.abs(back.x) + 0.09, Math.abs(hinge.x) + 0.12)
      const arm = new CatmullRomCurve3([
        hinge, hinge.clone().add(new Vector3(side * 0.085, 0, -0.014)),
        new Vector3(side * elbow, hinge.y, at.z - 0.27),
        new Vector3(side * elbow, hinge.y - 0.025, back.z + 0.13), back,
      ])
      add(new TubeGeometry(arm, 20, thick * 0.76, 8), frame)
      const pin = arm.getPoint(0.21)
      add(new CylinderGeometry(thick, thick, thick * 2.1, 12).translate(pin.x, pin.y, pin.z), trim)
      add(new SphereGeometry(thick * 0.5, 10, 6).translate(pin.x, pin.y, pin.z + thick), trim)
    }
    const mid = bridge[0].clone().lerp(bridge[1], 0.5).add(new Vector3(0, 0.037, 0.016))
    add(new TubeGeometry(new CatmullRomCurve3([bridge[0], mid, bridge[1]]), 12, thick * 0.82, 8), frame)
  })
}

/** Accessories this renderer can already build. */
export const SUPPORTED_ACCESSORIES = Object.keys(HEAD_GEAR) as HeadWear[]

/** Mount a hat or face accessory on its socket, in catalog colours when given. */
export function equipHat(rig: Rig, hat: HeadWear, colours?: GearColours): GearItem | null {
  const make = HEAD_GEAR[hat]
  if (!make) return null
  const gear = make(rig.sockets.get('ears'), colours, rig)
  // A raised claw approaches the cap from the side, at the root of the bill.
  if (hat === 'cap') gear.node.userData.brimRadius = 1.15
  const socket = rig.sockets.get(gear.socket)
  if (!socket) return null
  gear.node.scale.setScalar(socket.radius)
  socket.node.add(gear.node)
  return gear
}

/** The character config's old `accessory` field: a hat worn without a catalog piece. */
export function equipAccessory(rig: Rig, accessory: AvatarAccessory): GearItem | null {
  return accessory === 'none' ? null : equipHat(rig, accessory)
}
