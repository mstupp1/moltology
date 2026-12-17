/** Seasonal headwear, in units of the crown socket. */
import { CatmullRomCurve3, Color, CylinderGeometry, MeshPhysicalMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { roundedFrame, tailFeather, turned } from './gear-detail'
import { brimFit, darker, felt, gloss, item, metal, type GearColours } from './gear-socket'
import { loftDetail } from './loft'
import { workedSurface } from './materials'
import type { Rig } from './rig'

const TAU = Math.PI * 2

/** Small, irregular tufts with a soft silhouette even at thumbnail detail. */
export function pom(radius: number) {
  const g = new SphereGeometry(radius, Math.round(36 * loftDetail()), Math.round(22 * loftDetail()))
  const p = g.attributes.position
  const v = new Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const a = Math.atan2(v.x, v.z)
    const t = v.y / radius
    const tuft = 0.078 * Math.cos(9 * a + 4 * t) * Math.sin(17 * t) + 0.041 * Math.sin(6 * a - 17 * t)
    v.multiplyScalar(1 + (1 - t * t) * tuft)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
}

/** Turn every ring with the centreline, so a cap can fold down at
 * the tip without flattening into a fan. Gather cloth above the cuff. */
function stockingCap(elf: boolean) {
  const path = new CatmullRomCurve3((elf ? [
    [0, 0, 0], [0, 0.54, -0.02], [0.055, 1.06, -0.09], [0.18, 1.63, -0.26],
    [0.42, 2.04, -0.48], [0.72, 2.2, -0.59], [0.97, 2.06, -0.6],
  ] : [
    [0, 0, 0], [0, 0.44, 0], [0.16, 0.91, 0.025], [0.49, 1.278, 0.075],
    [0.97, 1.42, 0.16], [1.33, 1.22, 0.26], [1.45, 0.86, 0.32],
  ]).map(([x, y, z]) => new Vector3(x, y, z)))
  const sides = Math.round(48 * loftDetail())
  const rows = Math.round(32 * loftDetail())
  const geo = new CylinderGeometry(1, 1, 1, sides, rows, true)
  const pos = geo.attributes.position
  const z = new Vector3(0, 0, 1)
  const p = new Vector3()
  for (let i = 0; i <= rows; i++) {
    const t = 1 - i / rows
    const centre = path.getPointAt(t)
    const tangent = path.getTangentAt(t)
    const across = tangent.clone().cross(z).normalize()
    const front = across.clone().cross(tangent)
    const r = 0.038 + 1.035 * (1 - t) ** (elf ? 1.19 : 1.37)
    for (let k = 0; k <= sides; k++) {
      const a = k * TAU / sides
      const pleat = 0.046 * Math.sin(9 * a + 3 * t) + 0.025 * Math.cos(13 * a - 9 * t) + 0.043 * Math.cos(30 * t + 3 * Math.sin(a))
      const radius = r * (1 + pleat * Math.sin(Math.PI * Math.min(1, t * 1.8)))
      p.copy(centre).addScaledVector(across, radius * Math.sin(a)).addScaledVector(front, radius * Math.cos(a))
      pos.setXYZ(i * (sides + 1) + k, p.x, p.y, p.z)
    }
  }
  geo.computeVertexNormals()
  return { geo, tip: path.getPointAt(1) }
}

export function winterHat(rig: Rig | undefined, c: GearColours | undefined, elf: boolean) {
  return item('head', (add) => {
    const fit = brimFit(rig)
    const { geo, tip } = stockingCap(elf)
    const cap = felt(c?.material ?? (elf ? '#2f7a3a' : '#b8142a'))
    add(fit(geo), cap)
    if (!elf) {
      const fur = workedSurface(new MeshPhysicalMaterial({
        color: c?.trim ?? '#f7f3ec', roughness: 0.96, sheen: 0.87, sheenColor: 0xffffff,
      }), 'knit')
      const cuff = turned([[0.89, 0.04], [1.045, -0.012], [1.16, 0.01], [1.24, 0.07], [1.254, 0.185], [1.22, 0.287], [1.16, 0.356], [1.03, 0.388], [0.833, 0.311]], 80)
      const p = cuff.attributes.position
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getX(i), p.getZ(i))
        const bunch = Math.cos(16 * a + 1.4 * p.getY(i))
        const r = 1 + 0.015 * bunch + 0.012 * Math.cos(7 * a)
        p.setXYZ(i, p.getX(i) * r, p.getY(i) + 0.012 * bunch + 0.025 * Math.sin(3 * a), p.getZ(i) * r)
      }
      add(fit(cuff), fur)
      add(pom(0.316).translate(tip.x, tip.y - 0.12, tip.z), fur)
      return
    }
    const red = felt(c?.trim ?? '#c0182c')
    const gold = metal(c?.accent ?? '#e8c25a')
    const band = turned([[0.73, 0.08], [1.102, 0.008], [1.149, 0.074], [1.124, 0.2], [1.091, 0.28], [0.73, 0.28]], 100)
    const p = band.attributes.position
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i))
      const point = Math.max(0, (p.getY(i) - 0.2) / 0.08) * (1 - Math.abs(Math.sin(5 * a))) ** 1.27
      p.setXYZ(i, p.getX(i) * (1 - 0.2 * point), p.getY(i) + 0.412 * point, p.getZ(i) * (1 - 0.2 * point))
    }
    add(fit(band), red)
    for (let k = 0; k < 10; k++) add(fit(new SphereGeometry(0.051, 8, 6).translate(0, 0.63, 0.89).rotateY(k * TAU / 10)), gold)
    const bell = (g: BufferGeometry) => g.translate(tip.x, tip.y, tip.z)
    add(bell(new TorusGeometry(0.066, 0.021, 6, 14).translate(0, -0.052, 0)), gold)
    add(bell(turned([[0.1, -0.316], [0.176, -0.298], [0.176, -0.266], [0.121, -0.231], [0.1, -0.131], [0.051, -0.094], [0, -0.094]], 22)), gold)
    add(bell(new SphereGeometry(0.071, 12, 8).translate(0, -0.31, 0)), gold)
  })
}

/** Both felt hats have a bound brim. The capotain tapers in, while the
 * snowman's crown flares out and the sides of its brim curl upward. */
export function tallHat(rig: Rig | undefined, c: GearColours | undefined, pilgrim: boolean) {
  const radius = pilgrim ? 2.0 : 1.61
  const hat = item('head', (add) => {
    const fit = brimFit(rig)
    const base = c?.material ?? '#1b1a20'
    const fabric = felt(base)
    const edge = felt(darker(base, 0.32))
    const band = felt(pilgrim ? darker(base, 0.56) : (c?.trim ?? '#c0182c'))
    const r = pilgrim ? 1.036 : 0.885
    const top = pilgrim ? 0.85 : 0.97
    const h = pilgrim ? 1.62 : 1.358
    add(fit(turned([[r, 0.01], [r, 0.14], [r + (top - r) * 0.24, 0.45], [top, h - 0.104], [top + 0.01, h - 0.05], [top - 0.02, h], [top - 0.134, h + 0.012], [0, h - 0.02]], 52)), fabric)
    add(new TorusGeometry(top - 0.02, 0.024, 6, 48).rotateX(Math.PI / 2).translate(0, h - 0.017, 0), edge)
    const brim = (g: BufferGeometry) => {
      const p = g.attributes.position
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) / radius
        const z = p.getZ(i) / radius
        p.setY(i, p.getY(i) + (pilgrim ? 0.08 : 0.21) * x * x - 0.052 * z * z)
      }
      return fit(g.scale(1, 1, 0.92))
    }
    add(brim(turned([[0.73, 0.04], [1.1, 0.04], [radius * 0.8, 0.04], [radius, 0.04], [radius, 0.113], [radius * 0.8, 0.113], [1.1, 0.113], [0.73, 0.113]], 64)), fabric)
    add(brim(new TorusGeometry(radius, 0.045, 8, 64).rotateX(Math.PI / 2).translate(0, 0.076, 0)), edge)
    const r2 = r + 0.048 + (top - r) * 0.24
    add(fit(turned([[r - 0.03, 0.13], [r + 0.047, 0.15], [r2, 0.473], [r2 - 0.053, 0.484]], 52)), band)
    if (pilgrim) {
      const buckle = metal(c?.trim ?? '#d8a640', 0.32)
      const front = (g: BufferGeometry) => fit(g.rotateX(-0.13).translate(0, 0.339, 1.089))
      add(front(roundedFrame(0.55, 0.36, 0.061, 0.054, 0.035)), buckle)
      add(front(new CylinderGeometry(0.031, 0.031, 0.36, 10)), buckle)
      add(front(new CylinderGeometry(0.016, 0.022, 0.297, 8).rotateZ(Math.PI / 2).translate(0.144, 0, 0.026)), buckle)
    } else {
      const leaf = felt(c?.accent ?? '#2f7a3a')
      const berry = gloss(c?.trim ?? '#c0182c')
      const sprig = (g: BufferGeometry) => fit(g.translate(0, 0.4, 0.963).rotateY(0.56))
      for (const sign of [-1, 1]) {
        const blade = turned([[0, -0.055], [0.114, 0.098], [0.094, 0.144], [0.151, 0.231], [0.09, 0.27], [0.108, 0.34], [0, 0.465]], 12)
        add(sprig(blade.scale(1, 1, 0.31).rotateZ(sign * 0.86).rotateY(sign * 0.2)), leaf)
      }
      for (const [x, y] of [[-0.078, 0.004], [0.078, -0.014], [0.012, 0.114]]) {
        add(sprig(new SphereGeometry(0.087, 12, 8).translate(x, y, 0.075)), berry)
      }
    }
  })
  hat.node.userData.brimRadius = radius
  return hat
}

/** The silver branches and the central helper candle sit forward of the antenna roots. */
export function menorahHat(rig?: Rig, c?: GearColours) {
  return item('head', (add) => {
    const fit = brimFit(rig)
    const blue = felt(c?.material ?? '#1f4c9e')
    const dark = felt(darker(c?.material ?? '#1f4c9e', 0.27))
    const silver = metal(c?.trim ?? '#d9dde6', 0.24)
    add(fit(turned([[1.07, 0], [1.09, 0.175], [1.04, 0.33], [0.92, 0.496], [0.71, 0.647], [0.4, 0.75], [0, 0.802]], 48)), blue)
    add(fit(turned([[0.88, 0.01], [1.103, -0.016], [1.151, 0.044], [1.134, 0.143], [1.063, 0.21]], 48)), dark)
    add(fit(new TorusGeometry(1.126, 0.017, 6, 48).rotateX(Math.PI / 2).translate(0, 0.147, 0)), silver)
    const stand = (g: BufferGeometry) => g.translate(0, 0, 0.41)
    add(stand(turned([
      [0.39, 0.465], [0.396, 0.73], [0.36, 0.81], [0.21, 0.833],
      [0.184, 0.876], [0.14, 0.898], [0.105, 0.966], [0.068, 1.06],
      [0.062, 1.825], [0.102, 1.88], [0.073, 1.957], [0.07, 2.103],
    ], 20)), silver)
    const wax = new MeshPhysicalMaterial({ color: '#fff6dd', roughness: 0.55, clearcoat: 0.2 })
    const flame = new MeshPhysicalMaterial({ color: c?.accent ?? '#ffc24a', emissive: new Color(c?.accent ?? '#ffb13b'), emissiveIntensity: 1.18, roughness: 0.4 })
    const lights: BufferGeometry[] = []
    const candle = (x: number, h: number) => {
      const seat = (g: BufferGeometry) => stand(g.translate(x, h, 0))
      add(seat(turned([[0.047, -0.049], [0.089, -0.012], [0.076, 0.023], [0.116, 0.073], [0.107, 0.11], [0.065, 0.11]], 12)), silver)
      add(seat(turned([[0.064, 0.06], [0.064, 0.343], [0.056, 0.355], [0, 0.348]], 12)), wax)
      const light = turned([[0, 0.35], [0.047, 0.386], [0.061, 0.434], [0.05, 0.491], [0, 0.593]], 10)
      const p = light.attributes.position
      for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.sin(5 * x + 0.8) * (p.getY(i) - 0.35) ** 2 * 0.81)
      light.computeVertexNormals()
      lights.push(seat(light))
    }
    for (let k = 1; k <= 4; k++) {
      const r = k * 0.282
      const arm = new TorusGeometry(r, 0.048, 8, 12 + k * 4, Math.PI)
      add(stand(arm.rotateZ(Math.PI).scale(1, 0.816, 1).translate(0, 1.826, 0)), silver)
      for (const sign of [-1, 1]) candle(sign * r, 1.834)
    }
    candle(0, 2.104)
    add(mergeGeometries(lights), flame).castShadow = false
  })
}

export function turkeyHat(rig?: Rig, c?: GearColours) {
  return item('head', (add) => {
    const fit = brimFit(rig)
    const brown = felt(c?.material ?? '#6b4126')
    const cocoa = felt(darker(c?.material ?? '#6b4126', 0.32))
    const red = felt(c?.accent ?? '#c8283a')
    const honey = gloss(c?.trim ?? '#f2a23a')
    const white = gloss('#f8f4ea')
    const pupil = gloss('#141210')
    add(fit(new SphereGeometry(1.1, 36, 16, 0, TAU, 0, Math.PI / 2).scale(1, 0.87, 1)), brown)
    add(fit(new TorusGeometry(1.075, 0.119, 10, 44).rotateX(Math.PI / 2).translate(0, 0.105, 0)), cocoa)
    // Scalloped edging on the cap and five vanes with contrasting tips.
    for (let k = 0; k < 14; k++) {
      const edge = new SphereGeometry(0.224, 12, 8)
      add(fit(edge.scale(1.12, 0.68, 0.31).rotateX(-0.41).translate(0, 0.324, 1.009).rotateY(TAU * (k + 0.5) / 14)), brown)
    }
    for (let k = -2; k <= 2; k++) {
      const { vane, band, tip, shaft } = tailFeather(1.39 - Math.abs(k) * 0.055, 0.281)
      const at = (g: BufferGeometry) => g.rotateX(-0.29).rotateZ(k * 0.479).translate(0, 0.492, -0.631 - Math.abs(k) * 0.033)
      add(at(vane), cocoa)
      add(at(band), honey)
      add(at(tip), red)
      add(at(shaft), honey)
    }
    const neck = new CatmullRomCurve3([new Vector3(0, 0.607, 0.46), new Vector3(0, 0.987, 0.681), new Vector3(0, 1.295, 0.953)])
    add(new TubeGeometry(neck, 12, 0.236, 14), brown)
    add(new SphereGeometry(0.42, 24, 16).scale(0.98, 0.95, 1.05).translate(0, 1.411, 1.051), red)
    const beak = turned([[0.091, -0.084], [0.154, -0.025], [0.164, 0.016], [0.137, 0.093], [0.025, 0.302], [0, 0.306]], 16)
    add(beak.rotateX(Math.PI / 2).scale(1, 0.64, 1).translate(0, 1.375, 1.468), honey)
    add(new SphereGeometry(0.118, 14, 10).scale(0.81, 1.94, 0.89).translate(0, 1.102, 1.34), red)
    add(new SphereGeometry(0.061, 12, 8).scale(1, 2.69, 1).rotateX(-0.5).translate(0.078, 1.387, 1.588), red)
    for (const sign of [-1, 1]) {
      add(new SphereGeometry(0.11, 14, 10).translate(sign * 0.209, 1.551, 1.376), white)
      add(new SphereGeometry(0.064, 12, 8).translate(sign * 0.209, 1.552, 1.467), pupil)
      add(new SphereGeometry(0.021, 8, 6).translate(sign * 0.209 - 0.018, 1.577, 1.519), white)
    }
  })
}

/** New Year's celebratory cone hat ringed with tufted trim poms and spiral ribbons. */
export function partyHat(rig?: Rig, c?: GearColours) {
  return item('head', (add) => {
    const fit = brimFit(rig)
    const navy = felt(c?.material ?? '#141b38')
    const gold = metal(c?.trim ?? '#f2cc59', 0.26)
    const fluff = workedSurface(new MeshPhysicalMaterial({
      color: c?.trim ?? '#f2cc59', roughness: 0.94, sheen: 0.85, sheenColor: 0xffffff,
    }), 'knit')
    const cyan = gloss(c?.accent ?? '#36c9c6')
    const cone = new CylinderGeometry(0.06, 0.92, 1.56, 48, 20).translate(0, 0.8, 0)
    add(fit(cone), navy)
    for (const [y, r, mat] of [[0.46, 0.67, gold], [0.94, 0.42, cyan], [1.3, 0.23, gold]] as const) {
      add(fit(new TorusGeometry(r, 0.032, 8, 48).rotateX(Math.PI / 2).translate(0, y, 0)), mat)
    }
    for (let k = 0; k < 12; k++) {
      const puff = pom(0.145).translate(0, 0.07, 0.94).rotateY(k * TAU / 12)
      add(fit(puff), fluff)
    }
    add(fit(pom(0.26).translate(0, 1.66, 0)), fluff)
  })
}
