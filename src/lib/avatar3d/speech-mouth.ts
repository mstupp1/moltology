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
export function mouthTint(geo: BufferGeometry, part: 'mouth' | 'tongue' | 'tongueOut' | 'teeth' | 'lower', cols: number, rows: number) {
  const color = geo.getAttribute('color')
  for (let i = 0; i < color.count; i++) {
    const u = (i % (cols + 1)) * 2 / cols - 1
    const t = Math.floor(i / (cols + 1)) / rows
    const light = 1 - 0.55 * u * u
    if (part === 'mouth') {
      const v = light * (0.22 + 0.65 * t)
      color.setXYZ(i, v, v * 0.64, v * 0.9)
    } else if (part === 'tongue') {
      // Rounded 3D dome: shaded slightly in the back recess (t=0), warmly lit across the
      // upper-front surface, and falling off cleanly into shadow at the mouth floor (t=1),
      // with a soft median crease along u=0.
      const v = light * (0.86 + 0.12 * Math.sin(Math.PI * Math.min(1, t * 1.4)) - 0.52 * t * t - 0.14 * (1 - t) / (1 + 85 * u * u))
      color.setXYZ(i, v, v * v * 0.88, v * (0.68 + 0.24 * v))
    } else if (part === 'tongueOut') {
      // Hanging tongue below a closed smile: shaded under the upper lip (t=0), warmly lit toward
      // the protruding tip, with a soft median crease down the middle.
      const v = light * (0.58 + 0.4 * Math.sin(Math.PI * (0.15 + 0.72 * t)) - 0.16 * (1 - t * 0.4) / (1 + 85 * u * u))
      color.setXYZ(i, v, v * v * 0.88, v * (0.68 + 0.24 * v))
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
    const big = 1 + 0.38 * m.speech
    // Only the corners carry the emotion during speech. Release them
    // for puckers, a reaction's open grin and consonant lip closures.
    // The animator holds the speech flag as the final sound eases
    // shut. Ease the expression back in during that release.
    const hold = posed ? Math.max(0, 1 - m.open / 0.075) * (1 - m.press) : 0
    const shape = hold + (1 - hold) * 0.46 * lips.weight * (1 - m.press) * m.speech *
      Math.min(1, Math.max(0, (m.width - 0.62) / 0.34))
    const base = W * m.width * 1.2 * big * (1 + 0.16 * m.grin)
    const w = base + hold * (0.144 * lips.width - base)
    // On a short crab face the lower lip has less room to travel. Limit
    // the height against jawRoom and keep wide smiles horizontal rather than tall.
    const h = Math.min(bend.jawRoom, 0.088, H * m.open * big * (1 + 0.22 * m.grin) + hold * 0.0078)
    line.visible = !open
    line.scale.set(1 - 0.18 * m.press, 1 - 0.5 * m.press, 1)
    if (!open) {
      hole.show(false, 0)
      lip.show(false, 0)
      upper.show(false, 0)
      lower.show(false, 0)
      tongue.show(false, 0)
      return
    }

    // A very round pucker, a flatter top on vowels, a wide crescent smile with lifted corners for a grin.
    const stretch = Math.min(1, Math.max(0, (w - 0.075) * 22))
    const curve = (u: number) => h * (0.19 * stretch * (1 - m.grin) * u * u + 0.72 * m.grin * (u * u - 0.32)) +
      shape * (lips.rise * (u * u - 0.4) + lips.skew * u)
    const aperture = (u: number, v: number) => {
      const pinch = 1 - 0.25 * stretch * (1 - m.grin) * u * u
      const taper = 1 - 0.28 * m.grin * u * u
      const scale = v > 0 ? pinch * (1 - 0.84 * m.grin) : pinch * taper
      return curve(u) + h * v * scale
    }
    const yTop0 = aperture(0, 1)
    const yBot0 = aperture(0, -1)
    const span0 = Math.max(0.001, yTop0 - yBot0)
    const rawJaw = -0.22 * Math.max(0, h - H * 0.3) * Math.max(m.speech, 0.55 * m.grin)
    const jaw = Math.max(-yBot0 - bend.jawRoom, rawJaw)

    const up = Math.min(0.024, span0 * (0.42 + 0.3 * m.bite), 0.94 * h) * m.teethUp + m.bite * 0.54 * h
    const lo = Math.min(0.019, span0 * 0.44, 0.88 * h) * m.teethLo
    // Mute the tongue on tiny narrow "o" mouths unless raised for L; keep it off lip closures.
    const roundMute = Math.min(1, Math.max(0, (m.width - 0.38) / 0.28))
    const tongueRise = Math.min(1, Math.max(0, (m.open - 0.38) * 5.5)) * (m.tongueUp > 0.01 ? 1 : roundMute)
    const tongueHalf = 0.52 - 0.1 * m.tongueUp
    const tongueInset = Math.min(0.0042, span0 * 0.085) * (1 - 0.75 * m.tongueUp)
    const sideFloor = aperture(tongueHalf, -Math.sqrt(1 - tongueHalf * tongueHalf)) + tongueInset
    const basePeak = yBot0 + tongueInset + tongueRise * 0.36 * span0
    const raisedPeak = yTop0 - up * 0.85
    const peak = basePeak + m.tongueUp * Math.max(0, raisedPeak - basePeak) * 0.92
    const tongueCrest = Math.min(yTop0 - up * 0.9, Math.max(peak, sideFloor + 0.1 * span0 * tongueRise))
    const tongueY = (tongueCrest + yBot0) * 0.5
    const showTongue = tongueRise > 0.01 && tongueCrest > sideFloor + 0.0004

    hole.show(true, jaw)
    lip.show(true, jaw)
    upper.show(up > 0.0006, jaw + yTop0 - up / 2)
    lower.show(lo > 0.0006, jaw + yBot0 + lo / 2)
    tongue.show(showTongue, jaw + tongueY)

    const put = (p: typeof hole, i: number, x: number, y: number, z: number, offset = 0, nx = 0, ny = 0, nz = 1) => {
      const Y = y + jaw
      const by = Y > 0 ? bend.up : bend.down
      p.pos.setXYZ(i, x, y - offset, z - bend.x * x * x - by * Y * Y)
      normal.set(nx + 2 * bend.x * x * nz, ny + 2 * by * Y * nz, nz).normalize()
      p.nor.setXYZ(i, normal.x, normal.y, normal.z)
    }
    const surface = (j: number, p: typeof hole, x: number, top: number, bottom: number, offset: number, z: number) => {
      const puff = p === hole ? 0 : p === tongue ? 0.0005 : 0.001
      for (let r = 0; r <= ROWS; r++) {
        const t = r / ROWS
        const bulge = p === hole ? 0 : 4 * t * (1 - t) * (1 - x * x)
        put(p, r * (COLS + 1) + j, x * w, top + t * (bottom - top), z + puff * bulge, offset, 0.16 * x, (0.5 - t) * bulge)
      }
    }
    for (let j = 0; j <= COLS; j++) {
      const u = columns[j]
      const round = Math.sqrt(Math.max(0, 1 - u * u))
      surface(j, hole, u, aperture(u, round), aperture(u, -round), 0, 0.0056)
      const toothX = u * (0.82 + m.bite * 0.05)
      const side = Math.sqrt(1 - toothX * toothX)
      if (up > 0.0006) {
        const top = aperture(toothX, side)
        const floor = aperture(toothX, -side)
        const drop = up * Math.pow(round, 0.7)
        const bottom = m.bite > 0.01 ? top - drop : Math.max(floor + 0.001, top - drop)
        surface(j, upper, toothX, top, bottom, yTop0 - up / 2, 0.0078)
      }
      if (lo > 0.0006) {
        const bottom = aperture(toothX, -side)
        const ceiling = aperture(toothX, side)
        const top = Math.min(ceiling - 0.001, bottom + lo * Math.pow(round, 0.7))
        surface(j, lower, toothX, top, bottom, yBot0 + lo / 2, 0.0078)
      }
      if (showTongue) {
        const x = u * tongueHalf
        const floor = aperture(x, -Math.sqrt(1 - x * x)) + tongueInset
        const dome = Math.pow(round, 0.8) * (1 - 0.08 * Math.exp(-16 * u * u))
        const top = Math.max(floor, sideFloor + (tongueCrest - sideFloor) * dome)
        surface(j, tongue, x, top, floor, tongueY, 0.006)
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
