/** Headwear fitted around the face, in the mounting socket's units. */
import { CatmullRomCurve3, Color, CylinderGeometry, MeshPhysicalMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector3, type BufferGeometry } from 'three'
import { turned } from './gear-detail'
import { brimFit, cloth, darker, felt, gloss, item, metal, type GearColours } from './gear-socket'
import { loftDetail } from './loft'
import { workedSurface } from './materials'
import type { Rig } from './rig'

const TAU = 2 * Math.PI

/** Two twisted runners, cupped five-petal blooms and a pair of pointed leaves in each gap. */
export function flowerCrown(rig?: Rig, c?: GearColours) {
  return item('head', (add) => {
    const fit = brimFit(rig)
    const vine = felt(c?.trim ?? '#5b8a3c')
    const petals = [felt(c?.material ?? '#ff8fb1'), felt(c?.accent ?? '#fff2a8')]
    const pollen = gloss('#e3952f')
    const segments = Math.round(12 * loftDetail())
    for (const sign of [-1, 1]) {
      const points = Array.from({ length: 64 }, (_, i) => {
        const a = i * TAU / 64
        const r = 1.086 + sign * 0.048 * Math.cos(10 * a)
        return new Vector3(r * Math.sin(a), 0.19 + sign * 0.048 * Math.sin(10 * a), r * Math.cos(a))
      })
      add(fit(new TubeGeometry(new CatmullRomCurve3(points, true), 96, 0.054, 6, true)), vine)
    }
    for (let i = 0; i < 10; i++) {
      const a = i * TAU / 10
      const size = i % 2 ? 0.318 : 0.411
      const bloom = (g: BufferGeometry) => fit(g.scale(size, size, size).rotateZ(0.44 * i)
        .rotateX(i % 2 ? -0.32 : -0.18).translate(0, 0.293, 1.115).rotateY(a))
      for (let k = 0; k < 5; k++) {
        const petal = turned([[0, 0.06], [0.2, 0.19], [0.37, 0.55], [0.35, 0.79], [0.24, 0.96], [0, 1.03]], segments)
        const p = petal.attributes.position
        for (let j = 0; j < p.count; j++) p.setZ(j, p.getZ(j) * 0.47 + 0.17 * p.getY(j) ** 2 + 0.46 * p.getX(j) ** 2)
        petal.computeVertexNormals()
        add(bloom(petal.rotateZ(k * TAU / 5)), petals[i % 2])
      }
      add(bloom(new SphereGeometry(0.307, segments, 8).scale(1, 1, 0.76).translate(0, 0, 0.179)), pollen)
      for (const sign of [-1, 1]) {
        const leaf = turned([[0, -0.16], [0.1, -0.04], [0.123, 0.105], [0.075, 0.255], [0, 0.392]], 8)
        add(fit(leaf.scale(1, 1, 0.41).rotateZ(sign * 0.82).rotateX(-0.45).translate(0, 0.22, 1.135).rotateY(a + Math.PI / 10)), vine)
      }
    }
  })
}

/** Fit an oval bell around the shell. Width comes from the cheeks,
 * depth from the back and the forward surface of the eyelids. A crab's
 * wider shell doesn't need to push the bottom rim down over its belt. */
export function divingHelmet(rig?: Rig, c?: GearColours) {
  return item('face', (add) => {
    const seat = rig?.sockets.get('face')
    const head = rig?.wear?.head
    if (!seat?.at || !head || !rig) return
    const eye = rig.restWorldOf('eyeL').position
    const y = (head.mouthY + eye.y) / 2 + 0.021
    let width = 0
    let back = Infinity
    let front = -Infinity
    for (let i = 0; i <= 24; i++) {
      const s = head.loft.sAt(head.top + (head.mouthY - 0.115 - head.top) * i / 24)
      width = Math.max(width, head.loft.key(s).r)
      back = Math.min(back, head.loft.point(s, -Math.PI / 2).z)
      front = Math.max(front, head.loft.point(s, Math.PI / 2).z)
    }
    const z = (front + back) * 0.5
    const rx = Math.max(width * 1.14, (eye.x + head.eyeRadius * 1.4) * 1.36)
    const ry = Math.max(head.top - y + 0.058, y - head.mouthY + 0.24, rx * 0.68)
    const rz = Math.max(0.5 * (front - back) + 0.081, eye.z - z + 1.47 * head.eyeRadius)
    const local = (g: BufferGeometry) => g.translate(-seat.at!.x, y - seat.at!.y, z - seat.at!.z)
      .scale(1 / seat.radius, 1 / seat.radius, 1 / seat.radius)
    const brass = metal(c?.material ?? '#c08a3e', 0.3)
    const copper = metal(c?.trim ?? '#9a5a2e', 0.39)
    const dark = gloss(c ? darker(c.accent, 0.86) : '#345763')
    const segments = Math.round(56 * loftDetail())
    const bell = (path: [number, number][]) => local(turned(path, segments).rotateX(Math.PI / 2).scale(rx, ry, rz))
    add(bell([
      [0, -1.01], [0.36, -0.98], [0.64, -0.9], [0.81, -0.77], [0.92, -0.59], [0.978, -0.35],
      [1, -0.12], [1, 0.13], [0.98, 0.36], [0.94, 0.58], [0.878, 0.76], [0.815, 0.86],
    ]), brass)
    // Inward-facing liner closes the gap above the brow on short heads.
    add(bell([[0.775, 0.814], [0.887, 0.58], [0.946, 0.25], [0.94, -0.3], [0.68, -0.77], [0, -0.98]]), dark)
    // Reinforced back seam and a turned locking ring with twelve hexagonal bolts.
    add(bell([[0.978, -0.23], [1.011, -0.219], [1.012, -0.175], [0.986, -0.15]]), copper)
    add(bell([
      [0.77, 0.73], [0.88, 0.755], [0.91, 0.8], [0.907, 0.88], [0.891, 0.907],
      [0.782, 0.907], [0.76, 0.88], [0.76, 0.8], [0.77, 0.73],
    ]), copper)
    add(bell([[0.751, 0.876], [0.774, 0.906], [0.785, 0.933], [0.766, 0.964], [0.737, 0.947], [0.736, 0.89]]), brass)
    for (let i = 0; i < 12; i++) {
      const a = TAU * i / 12
      const bolt = turned([[0.015, -0.003], [0.018, 0], [0.017, 0.012], [0.013, 0.015], [0, 0.015]], 6)
      add(local(bolt.rotateX(Math.PI / 2).rotateZ(a).translate(0.839 * rx * Math.cos(a), 0.839 * ry * Math.sin(a), 0.907 * rz)), brass)
    }
    const glass = new MeshPhysicalMaterial({
      color: new Color(c?.accent ?? '#bfe7f0'), roughness: 0.09, clearcoat: 1,
      transparent: true, opacity: 0.136, depthWrite: false,
    })
    add(bell([[0.761, 0.908], [0.67, 0.996], [0.48, 1.096], [0.24, 1.158], [0, 1.18]]), glass).castShadow = false
    // Protect the side ports with a grille, leaving the whole face clear.
    for (const sign of [-1, 1]) {
      const port = (g: BufferGeometry) => local(g.rotateY(sign * Math.PI / 2).translate(sign * rx, 0, 0.135 * rz))
      const r = 0.29 * ry
      add(port(turned([[0.6, -0.5], [1.03, -0.54], [1.1, -0.29], [1.08, 0.1], [0.96, 0.19], [0.79, 0.15], [0.74, -0.15]], 28)
        .rotateX(Math.PI / 2).scale(r, r, r)), copper)
      add(port(new CylinderGeometry(0.88 * r, 0.86 * r, 0.012, 28).rotateX(Math.PI / 2).translate(0, 0, 0.086 * r)), dark)
      for (const dy of [-0.41, 0, 0.41]) {
        const half = r * Math.sqrt(0.82 ** 2 - dy ** 2)
        add(port(new CylinderGeometry(0.008, 0.008, 2 * half, 8).rotateZ(Math.PI / 2).translate(0, dy * r, r * 0.176)), brass)
      }
    }
    // The fill valve sits behind the feelers. A recessed hose coupling
    // on the back has three retaining ribs and a dark open bore.
    const valve = (g: BufferGeometry) => local(g.translate(0, ry - 0.012, -0.27 * rz))
    add(valve(turned([[0.058, -0.031], [0.066, 0.008], [0.042, 0.026], [0.026, 0.03], [0.022, 0.078], [0, 0.08]], 20)), copper)
    add(valve(new TorusGeometry(0.072, 0.012, 8, 24).rotateX(Math.PI / 2).translate(0, 0.065, 0)), copper)
    for (const angle of [0, Math.PI / 2]) add(valve(new CylinderGeometry(0.007, 0.007, 0.14, 8).rotateX(Math.PI / 2).rotateY(angle).translate(0, 0.065, 0)), brass)
    const hose = (g: BufferGeometry) => local(g.rotateX(-Math.PI / 2).translate(0, 0, -rz))
    add(hose(turned([[0.09, -0.046], [0.093, 0.01], [0.067, 0.03], [0.061, 0.091], [0.05, 0.099], [0.038, 0.092], [0.038, 0.04]], 20)), copper)
    for (const h of [0.039, 0.059, 0.079]) add(hose(new TorusGeometry(0.064, 0.006, 6, 20).rotateX(Math.PI / 2).translate(0, h, 0)), brass)
    add(hose(new CylinderGeometry(0.042, 0.042, 0.008, 20).translate(0, 0.061, 0)), dark)
  })
}

/** One continuous terry band. The front edge clears the brows, while
 * the back follows the actual shell across both high and low head shapes. */
export function sweatband(rig?: Rig, c?: GearColours) {
  return item('face', (add) => {
    const face = rig?.sockets.get('face')
    const head = rig?.wear?.head
    if (!face?.at || !head || !rig) return
    const brow = rig.restWorldOf('browL').position
    const front = brow.y + 0.02
    const back = head.eyeY + 0.013
    const h = 0.078
    const cols = Math.round(64 * loftDetail())
    const band = (profile: [number, number][]) => {
      const geo = turned(profile, cols)
      const pos = geo.attributes.position
      for (let j = 0; j <= cols; j++) {
        const theta = j * TAU / cols - Math.PI / 2
        const k = 0.5 + 0.5 * Math.sin(theta)
        const y = back + (front - back) * k
        const s = head.loft.sAt(Math.min(head.top - 0.041, y))
        const centre = head.loft.key(s)
        const p = head.loft.point(s, theta)
        const out = new Vector3(p.x - (centre.x ?? 0), 0, p.z - (centre.z ?? 0)).normalize()
        for (let i = 0; i < profile.length; i++) {
          const [lift, t] = profile[i]
          const q = p.clone().addScaledVector(out, lift - t * 0.022)
          q.y = y + t * h
          q.sub(face.at!).divideScalar(face.radius)
          pos.setXYZ(j * profile.length + i, q.x, q.y, q.z)
        }
      }
      geo.computeVertexNormals()
      return geo
    }
    const towel = workedSurface(new MeshPhysicalMaterial({ color: c?.material ?? '#ffffff', roughness: 0.94, sheen: 0.8, sheenColor: 0xffffff }), 'knit')
    towel.side = 2
    add(band([[-0.029, 0.04], [0.015, 0], [0.03, 0.09], [0.036, 0.22], [0.036, 0.8], [0.03, 0.93], [0.014, 1], [-0.032, 0.98], [-0.029, 0.04]]), towel)
    const stripe = cloth(c?.trim ?? '#ff3d7f')
    stripe.side = 2
    add(band([[0.037, 0.285], [0.038, 0.51]]), stripe)
    add(band([[0.037, 0.62], [0.037, 0.707]]), stripe)
  })
}
