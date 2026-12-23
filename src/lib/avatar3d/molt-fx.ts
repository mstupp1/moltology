/** What a molt throws about (prototype): chips of shell, stretching strands of slime, drips and puddles. */
import {
  CylinderGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  DoubleSide,
  DynamicDrawUsage,
  FrontSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type Object3D,
} from 'three'
import { jitter } from './motion'

const GRAVITY = 7.5
const DROPS = 130
const RINGS = 22
const SIDES = 10
const UP = new Vector3(0, 1, 0)

/** One end of a strand: a point that rides a bone. */
export interface Anchor {
  bone: Object3D
  at: Vector3
}

export function createMoltFx(colors: { shell: string[]; goo: string }) {
  const group = new Group()
  let count = 0
  const rand = () => jitter(++count * 1.7)

  // Chips: thrown in batches, they fall and stay where they land.
  const chipGeometry = new CylinderGeometry(0.055, 0.045, 0.05, 5)
  const chipMaterials = colors.shell.map((color) => new MeshPhysicalMaterial({ color, roughness: 0.4, clearcoat: 0.6, side: DoubleSide, shadowSide: FrontSide, dithering: true }))
  const chips: { mesh: Mesh; from: Vector3; v: Vector3; spin: number; age: number; lands: number }[] = []
  const throwChips = (n: number, from: Vector3, force: number) => {
    for (let i = 0; i < n; i++) {
      const mesh = new Mesh(chipGeometry, chipMaterials[chips.length % chipMaterials.length])
      mesh.castShadow = true
      mesh.scale.set(0.35 + rand() * 1.1, 0.24, 0.35 + rand() * 0.8)
      const angle = rand() * Math.PI * 2
      const out = (0.4 + rand() * 1.2) * force
      const v = new Vector3(Math.cos(angle) * out, (0.8 + rand() * 1.9) * force, Math.sin(angle) * out * 0.6 + 0.6 * force)
      const start = from.clone().add(new Vector3((rand() - 0.5) * 0.5, (rand() - 0.5) * 0.4, 0.1))
      const lands = (v.y + Math.sqrt(v.y * v.y + 2 * GRAVITY * Math.max(0, start.y - 0.012))) / GRAVITY
      chips.push({ mesh, from: start, v, spin: 5 + rand() * 10, age: 0, lands })
      group.add(mesh)
    }
  }

  const goo = new MeshPhysicalMaterial({ color: colors.goo, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, opacity: 0.55, envMapIntensity: 1.8, side: DoubleSide, dithering: true })

  // Drops: round in the air, stretched along their fall, flat where they hit.
  const dropGeometry = new SphereGeometry(1, 10, 8)
  const drops = new InstancedMesh(dropGeometry, goo, DROPS)
  drops.instanceMatrix.setUsage(DynamicDrawUsage)
  drops.frustumCulled = false
  drops.renderOrder = 3
  group.add(drops)
  // One hidden piece of each kind, so nothing is compiled for the first time mid-performance.
  for (const material of [goo, chipMaterials[0]]) {
    const sample = new Mesh(chipGeometry, material)
    sample.castShadow = true
    sample.visible = false
    group.add(sample)
  }
  const pool = Array.from({ length: DROPS }, () => ({ p: new Vector3(), v: new Vector3(), size: 0, hit: -1 }))
  let nextDrop = 0
  const spray = (n: number, from: Vector3, force: number, size = 0.022, aim?: Vector3) => {
    for (let i = 0; i < n; i++) {
      const d = pool[nextDrop++ % DROPS]
      const angle = rand() * Math.PI * 2
      const out = force * (0.3 + rand())
      d.p.copy(from)
      d.v.set(Math.cos(angle) * out, force * (0.2 + rand() * 1.1), Math.sin(angle) * out * 0.7)
      if (aim) d.v.addScaledVector(aim, force)
      d.size = size * (0.35 + 1.1 * rand() ** 2)
      d.hit = -1
    }
  }

  // Puddles: an uneven film that spreads under the feet.
  const puddleGeometry = new CircleGeometry(1, 40)
  {
    const pos = puddleGeometry.attributes.position
    for (let i = 1; i < pos.count; i++) {
      const a = ((i - 1) / 40) * Math.PI * 2
      const r = 0.82 + 0.1 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 5 + 2.4)
      pos.setXY(i, pos.getX(i) * r, pos.getY(i) * r)
    }
  }
  const film = goo.clone()
  film.opacity = 0.42
  const puddles: { mesh: Mesh; size: number; age: number }[] = []
  const spill = (x: number, z: number, size: number) => {
    const mesh = new Mesh(puddleGeometry, film)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x, 0.004 + puddles.length * 0.001, z)
    mesh.scale.setScalar(1e-3)
    group.add(mesh)
    puddles.push({ mesh, size, age: 0 })
  }

  // Strands: thick at both ends, thinner the further they stretch, until they let go.
  const strands: { mesh: Mesh; geometry: BufferGeometry; a: Anchor; b: Anchor; thick: number; limit: number; snapped: number; hang: number; tip: Vector3 }[] = []
  const index: number[] = []
  for (let r = 0; r < RINGS; r++) for (let s = 0; s < SIDES; s++) {
    const a = r * SIDES + s
    const b = r * SIDES + ((s + 1) % SIDES)
    index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES)
  }
  const string = (a: Anchor, b: Anchor, limit: number) => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array((RINGS + 1) * SIDES * 3), 3).setUsage(DynamicDrawUsage))
    geometry.setIndex(index)
    const mesh = new Mesh(geometry, goo)
    mesh.frustumCulled = false
    mesh.renderOrder = 3
    group.add(mesh)
    strands.push({ mesh, geometry, a, b, thick: 0.012 + rand() * 0.017, limit, snapped: -1, hang: 0.02 + 0.13 * rand() ** 2, tip: new Vector3() })
  }
  const from = new Vector3()
  const to = new Vector3()
  const side = new Vector3()
  const front = new Vector3()
  const p = new Vector3()
  const q = new Quaternion()
  const m = new Matrix4()
  const scale = new Vector3()

  const drawStrand = (s: (typeof strands)[number], dt: number) => {
    s.a.bone.localToWorld(from.copy(s.a.at))
    if (s.snapped < 0) {
      s.b.bone.localToWorld(to.copy(s.b.at))
      if (from.distanceTo(to) > s.limit) {
        s.snapped = 0
        s.tip.copy(to)
        spray(4, p.copy(from).lerp(to, 0.55), 0.7, 0.018)
      }
    } else {
      // The loose end whips back to the shell and hangs.
      s.snapped += dt
      const k = 1 - Math.exp(-s.snapped * 9)
      to.copy(s.tip).lerp(p.copy(from).add(side.set(0.012 * Math.sin(s.snapped * 7) * Math.exp(-s.snapped), -s.hang * (1 + 0.5 * Math.min(s.snapped / 3, 1)), 0.01)), k)
    }
    const span = from.distanceTo(to)
    const loose = s.snapped >= 0
    side.copy(to).sub(from).cross(front.set(0, 0, 1))
    if (side.lengthSq() < 1e-8) side.set(1, 0, 0)
    side.normalize()
    front.copy(to).sub(from).cross(side).normalize()
    const sag = loose ? 0 : 0.1 * Math.max(0, 1 - span / s.limit) + 0.03
    const pos = s.geometry.attributes.position as BufferAttribute
    for (let r = 0; r <= RINGS; r++) {
      const u = r / RINGS
      const waist = 0.3 + 0.7 * Math.abs(2 * u - 1) ** 1.6
      // Hanging: a thread thinning from where it clings, then a round drop.
      const drop = Math.sqrt(Math.max(0, 1 - ((u - 0.84) / 0.16) ** 2))
      const bead = loose ? Math.max(u < 0.84 ? (0.2 + 0.55 * (1 - u) ** 3) * Math.sqrt(Math.min(1, u * 5)) : 0, 0.95 * drop) : waist
      const radius = (s.thick * bead) / Math.sqrt(1 + span * 2.2)
      p.copy(from).lerp(to, u)
      p.y -= sag * 4 * u * (1 - u)
      for (let k = 0; k < SIDES; k++) {
        const a = (k / SIDES) * Math.PI * 2
        const c = Math.cos(a) * radius
        const d = Math.sin(a) * radius
        pos.setXYZ(r * SIDES + k, p.x + side.x * c + front.x * d, p.y + side.y * c + front.y * d, p.z + side.z * c + front.z * d)
      }
    }
    pos.needsUpdate = true
    s.geometry.computeVertexNormals()
  }

  return {
    group,
    throwChips,
    spray,
    spill,
    string,
    update(dt: number) {
      for (const c of chips) {
        c.age += dt
        const at = Math.min(c.age, c.lands)
        c.mesh.position.set(c.from.x + c.v.x * at, Math.max(0.012, c.from.y + c.v.y * at - (GRAVITY / 2) * at * at), c.from.z + c.v.z * at)
        if (c.age < c.lands) c.mesh.rotation.set(at * c.spin, at * c.spin * 0.7, 0)
        else c.mesh.rotation.set(0, at * c.spin, 0)
      }
      for (const s of strands) drawStrand(s, dt)
      pool.forEach((d, i) => {
        if (d.size && d.hit < 0) {
          d.v.y -= GRAVITY * dt
          d.p.addScaledVector(d.v, dt)
          if (d.p.y <= 0.004) {
            d.p.y = 0.004
            d.hit = 0
          }
        } else if (d.size) d.hit += dt
        if (d.hit >= 0) {
          // Flat, then slowly drying up.
          const dry = d.size * 1.7 * Math.max(0, 1 - d.hit / 5)
          scale.set(dry, 0.0025, dry)
          q.identity()
        } else {
          const speed = d.v.length()
          const long = 1 + Math.min(0.6, speed * 0.16)
          scale.set(d.size / Math.sqrt(long), d.size * long, d.size / Math.sqrt(long))
          q.setFromUnitVectors(UP, p.copy(d.v).divideScalar(speed || 1))
        }
        drops.setMatrixAt(i, m.compose(d.p, q, scale))
      })
      drops.instanceMatrix.needsUpdate = true
      for (const s of puddles) {
        s.age += dt
        const k = s.size * (1 - Math.exp(-s.age * 3.2))
        s.mesh.scale.set(Math.max(k, 1e-3), Math.max(k * 0.62, 1e-3), 1)
      }
    },
    /** Clear it all away, ready to be thrown about again. */
    reset() {
      for (const { mesh } of [...chips, ...puddles, ...strands]) mesh.removeFromParent()
      for (const s of strands) s.geometry.dispose()
      chips.length = puddles.length = strands.length = 0
      for (const d of pool) Object.assign(d, { size: 0, hit: -1 })
    },
    dispose() {
      group.removeFromParent()
      chipGeometry.dispose()
      dropGeometry.dispose()
      puddleGeometry.dispose()
      drops.dispose()
      goo.dispose()
      film.dispose()
      for (const s of strands) s.geometry.dispose()
      for (const c of chipMaterials) c.dispose()
    },
  }
}

export type MoltFx = ReturnType<typeof createMoltFx>
