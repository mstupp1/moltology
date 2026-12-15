/** The moving parts of a speaking face. All four surfaces use the same lip
 * contour so a row of teeth or a raised tongue stays joined to the mouth
 * even halfway between two sounds. In mouth space +Y is up, +Z faces out. */
import { PlaneGeometry, TorusGeometry, Vector3, type BufferGeometry, type Quaternion } from 'three'
import type { LipPose } from './faces'
import { mouthParams, type MouthParams } from './mouth-shapes'
import { withAo } from './parts'
import type { MaterialSlot, Rig } from './rig'

const W = 0.08
const H = 0.048
const COLS = 32
const ROWS = 8

/** Warm bounce in the lower mouth, shade at the roots of the teeth and
 * a soft crease in the tongue. These are RGB colours, unlike shell data. */
export function mouthTint(geo: BufferGeometry, part: 'mouth' | 'tongue' | 'teeth' | 'lower', cols: number, rows: number) {
  const color = geo.getAttribute('color')
  for (let i = 0; i < color.count; i++) {
    const u = (i % (cols + 1)) * 2 / cols - 1
    const t = Math.floor(i / (cols + 1)) / rows
    const light = 1 - 0.55 * u * u
    if (part === 'mouth') {
      const v = light * (0.22 + 0.65 * t)
      color.setXYZ(i, v, v * 0.64, v * 0.9)
    } else if (part === 'tongue') {
      const v = light * (0.94 - 0.42 * t * t - 0.14 * (1 - t) / (1 + 85 * u * u))
      color.setXYZ(i, v, v * v, v)
    } else {
      const root = part === 'lower' ? t : 1 - t
      const v = light * (1 - 0.53 * root ** 3) * (part === 'lower' ? 0.73 : 1)
      color.setXYZ(i, v, v * (0.88 + 0.12 * v), v * (0.82 + 0.18 * v))
    }
  }
  return geo
}

export function addSpeechParts(rig: Rig, parent: string, at: Vector3, quaternion: Quaternion) {
  const patch = (part: Parameters<typeof mouthTint>[1]) =>
    mouthTint(withAo(new PlaneGeometry(2 * W, 2 * H, COLS, ROWS)), part, COLS, ROWS)
  for (const name of ['mouthOpen', 'mouthTeethUp', 'mouthTeethLo', 'mouthTongue']) rig.addBone(name, parent, at, { quaternion })
  rig.add('mouthOpen', 'mouth', patch('mouth'))
  const lip = new TorusGeometry(1, 0.08, 6, COLS * 2)
  lip.scale(W, H, W)
  rig.add('mouthOpen', 'shell', withAo(lip, 0.87))
  rig.add('mouthTeethUp', 'teeth', patch('teeth'))
  rig.add('mouthTeethLo', 'teeth', patch('lower'))
  rig.add('mouthTongue', 'tongue', patch('tongue'))
}

export type MouthBend = { x: number; up: number; down: number; jawRoom: number; rest: LipPose }

/** Bind once after the rig is assembled. Only update the visible surfaces. */
export function bindSpeechMouth(rig: Rig, bend: MouthBend) {
  const line = rig.bone('mouthLine')
  const rest = rig.rest.get('mouthOpen')!
  const upAxis = new Vector3(0, 1, 0).applyQuaternion(rest.quaternion)
  const normal = new Vector3()
  const part = (name: string, slot: MaterialSlot) => {
    const mesh = rig.mesh(name, slot)!
    mesh.frustumCulled = false
    mesh.castShadow = false
    const bone = rig.bone(name)
    const pos = mesh.geometry.getAttribute('position')
    const nor = mesh.geometry.getAttribute('normal')
    const show = (show: boolean, offset: number) => {
      bone.visible = show
      if (!show) return
      bone.position.copy(rest.position).addScaledVector(upAxis, offset)
      pos.needsUpdate = nor.needsUpdate = true
    }
    return { pos, nor, show }
  }
  const hole = part('mouthOpen', 'mouth')
  const lip = part('mouthOpen', 'shell')
  const upper = part('mouthTeethUp', 'teeth')
  const lower = part('mouthTeethLo', 'teeth')
  const tongue = part('mouthTongue', 'tongue')
  // Around the lip and across the roll. Keep the angles independent of
  // the width and height, so the rim can taper all the way to a lip press.
  const lipGeometry = rig.mesh('mouthOpen')!.geometry
  const uv = lipGeometry.getAttribute('uv')
  const shades = lipGeometry.getAttribute('color')
  const rim = Array.from({ length: uv.count }, (_, i) => {
    const u = 2 * Math.PI * uv.getX(i)
    // Hide the back of the roll in the shell. Round the crest into the
    // face, with a darker inner edge just above the teeth.
    const a = Math.PI * uv.getY(i)
    const roll = Math.cos(a)
    shades.setXYZ(i, 0.82 + 0.18 * roll, 1, 0.08)
    return { x: Math.cos(u), y: Math.sin(u), roll, out: Math.sin(a) }
  })
  const columns = Array.from({ length: COLS + 1 }, (_, j) => -Math.cos(Math.PI * j / COLS))

  // No vertex uploads while a listener holds a face, or a speaker
  // sustains the same vowel. The bones still move with the head.
  const last = mouthParams()
  const keys = Object.keys(last) as (keyof MouthParams)[]
  const lastLips = { ...bend.rest, weight: -1 }
  return (m: MouthParams, lips: LipPose & { weight: number }) => {
    if (lips.weight === lastLips.weight && lips.rise === lastLips.rise && lips.width === lastLips.width &&
      lips.skew === lastLips.skew && keys.every(k => Math.abs(m[k] - last[k]) < 1e-5)) return
    Object.assign(last, m)
    Object.assign(lastLips, lips)
    const posed = lips.weight > 0.015
    const open = m.open > 0.06 || posed
    const big = 1 + 0.3 * m.speech
    // Only the corners carry the emotion during speech. Release them
    // for puckers, a reaction's open grin and consonant lip closures.
    // The animator holds the speech flag as the final sound eases
    // shut. Ease the expression back in during that release.
    const hold = posed ? Math.max(0, 1 - m.open / 0.075) * (1 - m.press) : 0
    const shape = hold + (1 - hold) * 0.32 * lips.weight * (1 - m.press) * m.speech *
      Math.min(1, Math.max(0, (m.width - 0.62) / 0.34))
    const base = W * m.width * 1.2 * big * (1 + 0.12 * m.grin)
    const w = base + hold * (0.144 * lips.width - base)
    // On a short crab face the lower lip has less room to travel. Limit
    // the drop first, then the vowel height as it nears the breastplate.
    const h = Math.min(bend.jawRoom, H * m.open * big * (1 + 0.85 * m.grin) + hold * 0.0078)
    const jaw = Math.max(h - bend.jawRoom, -0.22 * Math.max(0, h - H * 0.3) * m.speech)
    const up = Math.min(0.024, 0.94 * h) * m.teethUp + m.bite * 0.54 * h
    const lo = Math.min(0.019, 0.88 * h) * m.teethLo
    const tongueRise = Math.min(1, Math.max(0, (m.open + m.grin - 0.39) * 6))
    const tongueTop = -h + tongueRise * (0.75 * h + m.tongueUp * (1.26 * h - up))
    const tongueY = (tongueTop - h) * 0.5
    line.visible = !open
    line.scale.set(1 - 0.18 * m.press, 1 - 0.5 * m.press, 1)
    hole.show(open, jaw)
    lip.show(open, jaw)
    upper.show(open && up > 0.0006, jaw + h - up / 2)
    lower.show(open && lo > 0.0006, jaw - h + lo / 2)
    tongue.show(open && tongueRise > 0, jaw + tongueY)
    if (!open) return

    // A very round pucker, a flatter top on vowels, corners lifted for a smile.
    const stretch = Math.min(1, Math.max(0, (w - 0.075) * 22))
    const curve = (u: number) => h * (0.19 * stretch + 0.94 * m.grin) * u * u +
      shape * (lips.rise * (u * u - 0.4) + lips.skew * u)
    const aperture = (u: number, v: number) => curve(u) + h * v *
      (1 - 0.25 * stretch * u * u) * (v > 0 ? 1 - 0.4 * m.grin : 1)
    const put = (p: typeof hole, i: number, x: number, y: number, z: number, offset = 0, nx = 0, ny = 0, nz = 1) => {
      const Y = y + jaw
      const by = Y > 0 ? bend.up : bend.down
      p.pos.setXYZ(i, x, y - offset, z - bend.x * x * x - by * Y * Y)
      normal.set(nx + 2 * bend.x * x * nz, ny + 2 * by * Y * nz, nz).normalize()
      p.nor.setXYZ(i, normal.x, normal.y, normal.z)
    }
    const surface = (j: number, p: typeof hole, x: number, top: number, bottom: number, offset: number, z: number) => {
      for (let r = 0; r <= ROWS; r++) {
        const t = r / ROWS
        const bulge = p === hole ? 0 : 4 * t * (1 - t) * (1 - x * x)
        put(p, r * (COLS + 1) + j, x * w, top + t * (bottom - top), z + 0.001 * bulge, offset, 0.16 * x, (0.5 - t) * bulge)
      }
    }
    for (let j = 0; j <= COLS; j++) {
      const u = columns[j]
      const round = Math.sqrt(Math.max(0, 1 - u * u))
      surface(j, hole, u, aperture(u, round), aperture(u, -round), 0, 0.0056)
      const toothX = u * (0.81 + m.bite * 0.055)
      const side = Math.sqrt(1 - toothX * toothX)
      if (up > 0.0006) {
        const top = aperture(toothX, side)
        surface(j, upper, toothX, top, top - up * round, h - up / 2, 0.0078)
      }
      if (lo > 0.0006) {
        const bottom = aperture(toothX, -side)
        surface(j, lower, toothX, bottom + lo * round, bottom, -h + lo / 2, 0.0078)
      }
      if (tongueRise > 0) {
        const x = u * (0.68 - 0.18 * m.tongueUp)
        const bottom = aperture(x, -Math.sqrt(1 - x * x))
        const arch = round * (1 - 0.33 * u * u) * (1 - 0.045 / (1 + u * u * 80))
        surface(j, tongue, x, bottom + (tongueTop + h) * arch, bottom, tongueY, 0.0066)
      }
    }

    const thick = Math.min(0.007, h * 0.37)
    for (let i = 0; i < rim.length; i++) {
      const { x, y, roll, out } = rim[i]
      const edge = thick * (1 - 0.28 * stretch * x * x)
      const radius = edge * (0.5 + 1.32 * roll)
      const slope = roll * (1 - 0.83 * Math.max(0, roll))
      put(lip, i, (w + radius) * x, aperture(x, y) + radius * y,
        0.003 + out * (0.0054 + 0.27 * edge), 0, x * slope, y * slope, 0.54 + out)
    }
  }
}
