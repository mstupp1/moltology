/**
 * Gear. Every item is built for a socket of radius 1 and scaled to the socket it lands on, so
 * one hat fits any head shape or species. Items carry their own materials.
 */
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, LatheGeometry, MeshPhysicalMaterial, PlaneGeometry, RingGeometry, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { AvatarAccessory } from '../avatar/traits'
import type { HeadWear } from '../gear/types'
import type { Rig, SocketInfo } from './rig'
import { loftDetail } from './loft'
import { visorEdgeMaterial, visorGlassMaterial, workedSurface } from './materials'
import { brimFit, darker, felt, gloss, item, metal, type GearColours, type GearItem, type SocketGear } from './gear-socket'
import { headset } from './gear-headset'
import { turned } from './gear-detail'
import { menorahHat, partyHat, pom, tallHat, turkeyHat, winterHat } from './gear-holidays'
import { divingHelmet, flowerCrown, sweatband } from './gear-headwear'
export type { GearColours, GearItem } from './gear-socket'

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
      // Topstitch the four canvas panels from the sweatband to the crown.
      for (let i = 0; i < 4; i++) {
        const seam = new CatmullRomCurve3([
          new Vector3(0, 0.14, 1.087), new Vector3(0, 0.51, 1.018),
          new Vector3(0, 0.704, 0.979), new Vector3(0, 0.76, 0.922),
        ])
        add(fit(new TubeGeometry(seam, 12, 0.012, 6).rotateY((i + 0.5) * Math.PI / 2)), shade)
      }
      add(crown([[1.075, 0.13], [1.103, 0.17], [1.094, 0.225], [1.057, 0.237]]), trim)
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
      // Flat ribbon tails spill from under the knot onto the woven brim.
      for (const side of [-1, 1]) {
        const tail = new PlaneGeometry(1, 1, 4, 10)
        const p = tail.attributes.position
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i)
          const t = 0.5 - p.getY(i)
          const d = t * (0.82 + 0.15 * side + 0.17 * Math.abs(x))
          p.setXYZ(i, x * 0.187 + side * d * 0.27, 0.063 * Math.exp(-10 * d) + 0.018, 1.109 + d)
        }
        trim.side = 2
        add(brim(tail.rotateY(-0.84)), trim)
      }
    }
  })
  hat.node.userData.brimRadius = radius
  return hat
}

/** Every hat and face accessory build. A new hat goes in HATS, a new face piece in FACE_GEAR (src/lib/gear/types.ts). */
const HEAD_GEAR: Record<HeadWear, (socket?: SocketInfo, c?: GearColours, rig?: Rig) => SocketGear> = {
  santa_hat: (_s, c, rig) => winterHat(rig, c, false),
  elf_hat: (_s, c, rig) => winterHat(rig, c, true),
  top_hat: (_s, c, rig) => tallHat(rig, c, false),
  menorah_hat: (_s, c, rig) => menorahHat(rig, c),
  crown: (_s, c, rig) =>
    item('head', (add) => {
      const fit = brimFit(rig)
      const pearl = c?.key === 'pearl-crown'
      const gold = metal((pearl ? c?.trim : c?.material) ?? '#f5b93a')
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
      add(fit(band), gold)
      add(fit(new TorusGeometry(1.046, 0.026, 6, 56).rotateX(Math.PI / 2).translate(0, 0.086, 0)), gold)
      const jewels = [c?.accent ?? '#e8364f', pearl ? (c?.material ?? '#f1ead9') : '#22d3ee'].map((color) =>
        new MeshPhysicalMaterial({ color, roughness: 0.12, clearcoat: 1, emissive: new Color(darker(color, 0.72)) }))
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2
        const orb = new SphereGeometry(pearl ? 0.13 : 0.09, 14, 10)
        orb.translate(0, 0.91, 1.045).rotateY(a)
        add(fit(orb), pearl ? jewels[1] : gold)
        add(fit(turned([[0.036, 0.751], [0.118, 0.814], [0.113, 0.838], [0.062, 0.835]], 12)
          .translate(0, 0, 1.045).rotateY(a)), gold)
        const bead = new SphereGeometry(0.053, 10, 6).scale(1, 1, 0.57)
        add(fit(bead.translate(0, 0.239, 1.041).rotateY(a + Math.PI / 5)), jewels[1])
        const bezel = new TorusGeometry(0.131, 0.024, 6, 12)
        bezel.scale(1, 1.26, 1).translate(0, 0.32, 1.06).rotateY(a)
        add(fit(bezel), gold)
        const gem = new SphereGeometry(0.126, 10, 6)
        gem.scale(1, 1.26, 0.66).translate(0, 0.32, 1.068).rotateY(a)
        add(fit(gem), jewels[i % 2])
      }
    }),
  hard_hat: (_s, c, rig) =>
    item('head', (add) => {
      const fit = brimFit(rig)
      const shell = gloss(c?.material ?? '#ffc928')
      const trim = c ? gloss(c.trim) : shell
      const dome = new SphereGeometry(1.12, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2)
      dome.scale(1, 0.86, 1.04)
      add(fit(dome), shell)
      // Bevel the brim and roll it underneath. Three moulded ribs follow the dome.
      const brim = new LatheGeometry([
        new Vector2(0.9, -0.02), new Vector2(1.31, -0.02), new Vector2(1.36, 0.008),
        new Vector2(1.36, 0.04), new Vector2(1.32, 0.07), new Vector2(0.9, 0.1),
      ], 48)
      brim.scale(1, 1, 1.12).translate(0, 0, 0.1)
      add(fit(brim), shell)
      const recess = felt(c ? darker(c.material, 0.7) : '#91510a')
      const lip = new TorusGeometry(1.31, 0.024, 6, 48).rotateX(Math.PI / 2).scale(1, 1, 1.12).translate(0, 0.016, 0.1)
      add(fit(lip), trim)
      // Three recessed vents on either side, with a reinforced rim.
      for (const side of [-1, 1]) {
        for (const off of [-0.32, 0, 0.32]) {
          const at = (g: BufferGeometry) => fit(g.rotateX(-0.5).translate(0, 0.43, 1.012).rotateY(side * (1.44 + off)))
          add(at(new SphereGeometry(1, 12, 8).scale(0.103, 0.039, 0.024)), recess)
          add(at(new TorusGeometry(0.081, 0.016, 6, 16).scale(1.29, 0.61, 1)), trim)
        }
      }
      for (const x of [-0.38, 0, 0.38]) {
        const r = Math.sqrt(1.12 ** 2 - x ** 2)
        const ridge = new TorusGeometry(r, x ? 0.047 : 0.085, 8, 28, Math.PI)
        ridge.rotateY(Math.PI / 2).scale(1, 0.86, 1.04).translate(x, 0, 0)
        add(fit(ridge), x ? shell : trim)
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
      // Raised lozenges alternate with four smaller, recessed settings.
      // The wider centre stone is legible even at portrait scale.
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2
        const setting = (r: number, depth: number) => place(new SphereGeometry(1, 4, 2)
          .scale(r, r * 1.26, depth).translate(0, 0, radius).rotateY(a))
        const r = i === 0 ? 0.245 : 0.186
        bands.push(setting(r, 0.27))
        inlay.push(setting(r * 0.69, 0.31))
        const small = (size: number, depth: number) => place(new SphereGeometry(1, 4, 2)
          .scale(size, size, depth).translate(0, 0, radius).rotateY(a + Math.PI / 4))
        bands.push(small(0.124, 0.232))
        inlay.push(small(0.078, 0.246))
      }
      add(mergeGeometries(bands), rim).castShadow = false
      add(mergeGeometries(inlay), light).castShadow = false
    }),
  beanie: (_s, c, rig) =>
    item('head', (add) => {
      const fit = brimFit(rig)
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
        return fit(geo)
      }
      add(knit([[1.06, 0.05], [1.12, 0.34], [1.08, 0.56], [0.94, 0.82], [0.69, 1.05], [0.36, 1.19], [0, 1.22]], 12, 0.025),
        workedSurface(new MeshPhysicalMaterial({ color: c?.material ?? '#2f7ff0', roughness: 0.92 }), 'knit'))
      add(knit([[1, 0.1], [1.06, -0.04], [1.18, -0.04], [1.23, 0.04], [1.23, 0.28], [1.19, 0.35], [1.09, 0.38], [1, 0.33]], 32, 0.018),
        felt(c ? darker(c.material, 0.3) : '#1c4fb8'))
      const yarn = felt(c?.trim ?? '#e4f2ff')
      add(pom(0.324).translate(0, 1.42, -0.16), yarn)
      // A folded label wraps over the ribbed turnback, with two lines
      // of contrasting thread. Seat every corner on the curved cuff.
      const label = (g: BufferGeometry) => fit(g.translate(0, 0.151, 1.262).rotateY(-0.52))
      const patch = new PlaneGeometry(0.244, 0.266, 8, 4)
      const q = patch.attributes.position
      for (let i = 0; i < q.count; i++) q.setZ(i, -(q.getX(i) ** 2) * 0.42)
      add(label(patch), yarn)
      const thread = felt(c?.accent ?? '#164193')
      for (const y of [-0.04, 0.04]) add(label(new CylinderGeometry(0.013, 0.013, 0.159, 6).rotateZ(Math.PI / 2).translate(0, y, 0.006)), thread)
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
      const knot = felt(c?.trim ?? '#d42561')
      ribbon.side = 2
      // Notched ribbon ends emerge behind the knot and turn over the brow.
      for (const side of [1, -1]) {
        const tail = new PlaneGeometry(1, 1, 6, 8)
        const p = tail.attributes.position
        for (let i = 0; i < p.count; i++) {
          const t = 0.5 - p.getY(i)
          const u = p.getX(i)
          const d = t * (0.56 + Math.abs(u) * 0.27)
          p.setXYZ(i, side * 0.66 * d + u * 0.271, -0.63 * d + side * 0.18 * u, -0.09 + 0.76 * d + 0.052 * Math.cos(9 * d))
        }
        tail.computeVertexNormals()
        add(pin(tail), ribbon)
      }
      add(pin(turned([[0.062, -0.245], [0.152, -0.209], [0.183, -0.126], [0.161, 0.088], [0.181, 0.188], [0.106, 0.238], [0, 0.241]], 24).scale(1, 1, 1.31)), knot)
    }),
  headset: (socket, c, rig) => headset(socket, c, rig, false),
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
      const cols = Math.round(52 * loftDetail())
      const rows = Math.round(14 * loftDetail())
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

      // A narrow readout at the outer edge stays clear of the pupils.
      // The holographic model adds a three-row checklist on the glass.
      const lightLines: BufferGeometry[] = []
      const trace = (path: [number, number][], radius: number) => {
        const points = path.map(([u, v]) => shieldPos(u, v).addScaledVector(shieldOut(u), 0.019 * uScale))
        lightLines.push(new TubeGeometry(new CatmullRomCurve3(points), 8, radius * uScale, 5))
      }
      for (const side of [-1, 1]) {
        trace([[side * 0.67, 0.808], [side * 0.857, 0.792], [side * 0.91, 0.69], [side * 0.91, 0.45]], 0.011)
      }
      if (c?.key === 'holo-glass-visor') {
        for (let i = 0; i < 3; i++) {
          const y = 0.42 - i * 0.255
          trace([[-0.904, y], [-0.88, y - 0.067], [-0.844, y + 0.079]], 0.01)
          trace([[-0.803, y], [-0.765, y], [-0.627 - 0.027 * i, y]], 0.008)
        }
      }
      const display = add(mergeGeometries(lightLines), ledMat)
      display.castShadow = display.receiveShadow = false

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
  star_glasses: (_s, c, rig) => glasses(rig, c, 'star'),
  heart_glasses: (_s, c, rig) => glasses(rig, c, 'heart'),
  party_hat: (_s, c, rig) => partyHat(rig, c),
  sun_hat: (_s, c, rig) => brimHat(rig, c, false),
  bucket_hat: (_s, c, rig) => brimHat(rig, c, true),
  headset_mic: (socket, c, rig) => headset(socket, c, rig, true),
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
        const eyelet = (g: BufferGeometry) => fit(g.rotateX(-0.828).translate(0, 0.692, 0.796).rotateY(i * Math.PI / 3))
        add(eyelet(new TorusGeometry(0.044, 0.014, 6, 14)), seam)
        add(eyelet(new CircleGeometry(0.034, 14)), bill)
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
      for (const t of [1, 0.84, 0.7]) {
        const line = Array.from({ length: 41 }, (_, i) => billAt((i / 40 - 0.5) * Math.PI, t))
        add(fit(new TubeGeometry(new CatmullRomCurve3(line), 48, t === 1 ? 0.038 : 0.012, 6)), t === 1 ? bill : seam)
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
  flower_crown: (_s, c, rig) => flowerCrown(rig, c),
  pilgrim_hat: (_s, c, rig) => tallHat(rig, c, true),
  turkey_hat: (_s, c, rig) => turkeyHat(rig, c),
  diving_helmet: (_s, c, rig) => divingHelmet(rig, c),
  sweatband: (_s, c, rig) => sweatband(rig, c),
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
function normalizedContour(pts: [number, number][]): [number, number][] {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const [x, y] of pts) {
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const hx = Math.max(1e-6, (maxX - minX) / 2)
  const hy = Math.max(1e-6, (maxY - minY) / 2)
  return pts.map(([x, y]) => [(x - cx) / hx, (y - cy) / hy])
}

const STAR_POLY = normalizedContour(
  Array.from({ length: 10 }, (_, k) => {
    const a = Math.PI / 2 + k * Math.PI / 5
    const r = k % 2 === 0 ? 1 : 0.44
    return [r * Math.cos(a), r * Math.sin(a)] as [number, number]
  }),
)

const HEART_POLY = normalizedContour(
  Array.from({ length: 120 }, (_, k) => {
    const t = (k / 120) * Math.PI * 2
    const x = 16 * Math.sin(t) ** 3
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)
    return [x, y] as [number, number]
  }),
)

/** Intersect a ray from (0, 0) at `angle` with a closed star-shaped polygon containing the origin. */
function rayPolygon(poly: [number, number][], angle: number): [number, number] {
  const dx = Math.cos(angle)
  const dy = Math.sin(angle)
  let bestT = Infinity
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i]
    const [bx, by] = poly[(i + 1) % poly.length]
    const ex = bx - ax
    const ey = by - ay
    const det = dy * ex - dx * ey
    if (Math.abs(det) < 1e-9) continue
    const t = (ay * ex - ax * ey) / det
    const s = (dx * ay - dy * ax) / det
    if (t > 0 && s >= -1e-4 && s <= 1 + 1e-4 && t < bestT) bestT = t
  }
  const r = Number.isFinite(bestT) ? bestT : 1
  return [r * dx, r * dy]
}

/** Eyewear built to clear each species' eyes and stay above the grin line. */
function glasses(rig: Rig | undefined, c: GearColours | undefined, style: 'wire' | 'dark' | 'acetate' | 'star' | 'heart'): SocketGear {
  const dark = style === 'dark'
  const wire = style === 'wire'
  const novelty = style === 'star' || style === 'heart'
  return item('face', (add) => {
    const face = rig?.sockets.get('face')
    const head = rig?.wear?.head
    const frame = wire || style === 'star'
      ? metal(c?.material ?? '#a3acb5', 0.28)
      : gloss(c?.material ?? (dark ? '#17171a' : '#6a3d1e'))
    const trim = metal(c?.trim ?? '#a3acb5', 0.3)
    const glass = new MeshPhysicalMaterial({
      color: dark ? (c?.accent ?? '#24262c') : (c?.accent ?? '#dfe9ee'),
      roughness: 0.1, metalness: dark || style === 'star' ? 0.3 : 0, clearcoat: 1,
      transparent: true, opacity: dark ? 0.96 : novelty ? 0.72 : 0.14, side: 2, depthWrite: false,
    })
    const thick = wire ? 0.022 : dark ? 0.053 : novelty ? 0.036 : 0.044
    // Include the creases at the corners of a grin, which can sit well above
    // the mouth line. Leave a little space for the lens projecting forward.
    const mouth = rig?.mesh('mouthLine', 'mouth')?.geometry.getAttribute('restPos')
    let top = head?.mouthY ?? 0
    if (mouth) for (let i = 0; i < mouth.count; i++) top = Math.max(top, mouth.getY(i))
    const floor = face?.at ? (top + 0.012 - face.at.y) / face.radius : -0.5
    const radius = head && face ? head.eyeRadius / face.radius : 0.32
    const bridge: Vector3[] = []
    const patterned: BufferGeometry[] = []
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
      // Round wires, soft rectangular acetate, dark brow shades, or novelty star/heart frames.
      const power = wire ? 2 : dark ? 3.6 : 2.7
      const point = (angle: number, radial = 1) => {
        let u: number
        let v: number
        if (novelty) {
          const [px, py] = rayPolygon(style === 'star' ? STAR_POLY : HEART_POLY, angle)
          u = px * radial
          v = py * radial
        } else {
          const x = Math.cos(angle)
          const y = Math.sin(angle)
          const scale = radial / Math.pow(Math.abs(x) ** power + Math.abs(y) ** power, 1 / power)
          u = x * scale
          v = y * scale
        }
        return new Vector3(
          at.x + side * halfW * u * (1 + (wire || novelty ? 0 : 0.075 * v)),
          at.y + halfH * v,
          at.z + 0.035 * (1 - radial ** 2) - (wire ? 0.025 : novelty ? 0.04 : 0.082) * Math.max(0, u) ** 2,
        )
      }
      const segments = novelty ? 90 : 48
      const rim = Array.from({ length: segments }, (_, i) => point(i * Math.PI * 2 / segments))
      const edging = new TubeGeometry(new CatmullRomCurve3(rim, true), novelty ? 96 : 64, thick, 8, true)
      if (style === 'acetate') {
        // Amber and umber patches follow the curve through the frame's bevel.
        const p = edging.attributes.position
        const tint = new Float32Array(p.count * 3)
        const amber = new Color('#c77a36')
        const shade = new Color()
        for (let i = 0; i < p.count; i++) {
          const a = 17 * p.getX(i) + 6.5 * p.getY(i)
          const b = 22 * p.getY(i) - 8 * p.getZ(i)
          const mottle = Math.sin(a + 1.7 * Math.cos(b)) * Math.sin(b + a * 0.4)
          shade.copy(frame.color).multiplyScalar(0.36).lerp(amber, (0.5 + 0.5 * mottle) ** 1.85).toArray(tint, i * 3)
        }
        edging.setAttribute('color', new BufferAttribute(tint, 3))
        patterned.push(edging)
      } else add(edging, frame)
      const lens = new RingGeometry(0, 1, segments, 5)
      const pos = lens.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const y = pos.getY(i)
        const p = point(Math.atan2(y, side * x), Math.hypot(x, y))
        pos.setXYZ(i, p.x, p.y, p.z)
      }
      lens.computeVertexNormals()
      add(lens, glass).castShadow = false
      bridge.push(point(Math.PI - (novelty ? 0.14 : 0.22)))
      if (wire) {
        const pad = point(Math.PI + 0.29)
        add(new SphereGeometry(0.036, 10, 8).scale(0.89, 1.83, 0.83).rotateZ(side * -0.32)
          .translate(pad.x, pad.y, pad.z - 0.014), trim)
      } else if (!novelty) {
        // A reinforced top corner and two flush pins sit on the front of the hinge.
        const corner = [0.048, 0.22, 0.44, 0.62, 0.8].map((a) => point(a))
        add(new TubeGeometry(new CatmullRomCurve3(corner), 10, thick * 1.1, 8), frame)
        for (const a of [0.19, 0.455]) {
          const p = point(a)
          add(new SphereGeometry(0.019, 8, 6).scale(1.28, 1, 0.58).translate(p.x, p.y, p.z + thick * 1.08), trim)
        }
      }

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
      const tip = new CatmullRomCurve3([arm.getPoint(0.67), arm.getPoint(0.82), back, back.clone().add(new Vector3(0, -0.055, -0.042))])
      add(new TubeGeometry(tip, 10, thick * 1.05, 8), frame)
      const pin = arm.getPoint(0.21)
      add(new CylinderGeometry(thick, thick, thick * 2.1, 12).translate(pin.x, pin.y, pin.z), trim)
      add(new SphereGeometry(thick * 0.5, 10, 6).translate(pin.x, pin.y, pin.z + thick), trim)
    }
    if (patterned.length) {
      const acetate = gloss('#ffffff')
      acetate.vertexColors = true
      add(mergeGeometries(patterned), acetate)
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
  if (hat === 'cap' || hat === 'hard_hat') gear.node.userData.brimRadius = hat === 'cap' ? 1.15 : 1.38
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
