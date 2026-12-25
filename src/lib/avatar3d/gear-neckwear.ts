/**
 * Worn over any garment: capes, scarves, stoles and lanyards. They all start from the same seat
 * along the collar (gear-fit.ts) and clear whatever is underneath.
 */
import { BoxGeometry, CylinderGeometry, TorusGeometry, Vector3 } from 'three'
import { panel, roundedFrame } from './gear-detail'
import { bodyMap, loop, neckSeat, type BodyMap } from './gear-fit'
import { Kit, SIDES, smooth, stud, tube, v, type Tone } from './gear-kit'
import { loftDetail } from './loft'
import { alongY, placed, surfacePatch } from './parts'
import { lookQuaternion, type Wearable } from './rig'

const PI = Math.PI
const TAU = PI * 2
const BACK = v(0, 0, -1)
const FRONT = v(0, 0, 1)
const path = (n: number, point: (t: number) => Vector3) => Array.from({ length: n + 1 }, (_, i) => point(i / n))

/** A loop with a metal clip and a rigid card. Both ends stay on the clip when the upper body turns. */
export function lanyard(kit: Kit, wear: Wearable): void {
  const { crab, map, seat } = neckSeat(kit, wear)
  const bone = wear.head.bone
  const shoulder = seat(0.62, 0.012)
  const clip = map.outside(v(0, shoulder.y - (crab ? 0.075 : 0.15), map.centre.z + 0.1), 0.036)
  const front = (s: number) => path(5, (t) => {
    const p = clip.clone().lerp(v(s * shoulder.x, shoulder.y, shoulder.z), t)
    return map.outside(p, 0.013)
  }).slice(1, -1)
  const round = path(44, (t) => seat(0.62 + (TAU - 1.24) * t, 0.012))
  kit.addWorld(bone, 'fabric', tube([clip, ...front(1), ...round, ...front(-1).reverse(), clip], 0.012, 128))
  const box = (tone: 'trim' | 'soft' | 'paint' | 'dark', w: number, h: number, d: number, x: number, y: number, z: number) =>
    kit.addWorld(bone, tone, panel(w, h, d, Math.min(h / 3, 0.011), 1).translate(clip.x + x, clip.y + y, clip.z + z))
  box('soft', 0.124, 0.148, 0.012, 0, -0.094, 0)
  box('paint', 0.125, 0.036, 0.015, 0, -0.037, 0)
  box('trim', 0.026, 0.048, 0.018, 0, -0.012, 0.005)
  kit.addWorld(bone, 'trim', stud(clip.clone().add(v(0, 0, 0.008)), v(0, 0, 1), 0.019))
  kit.addWorld(bone, 'trim', roundedFrame(0.038, 0.029, 0.008, 0.004).translate(0, clip.y, clip.z + 0.009))
  kit.addWorld(bone, 'paint', stud(clip.clone().add(v(-0.031, -0.083, 0.006)), v(0, 0, 1), 0.018))
  box('dark', 0.05, 0.009, 0.004, 0.019, -0.076, 0.007)
  box('dark', 0.038, 0.007, 0.004, 0.013, -0.093, 0.007)
  for (let i = 0; i < 13; i++) box('dark', i % 3 ? 0.003 : 0.006, 0.018, 0.004, (i - 6) * 0.007, -0.143, 0.007)
  box('dark', 0.056, 0.009, 0.004, -0.013, -0.12, 0.007)
}

/**
 * A strip of cloth hanging from `start`, resting on whatever is under it and carrying on straight
 * down past the hem. Colour blocks along it share the same cross-section, so they meet exactly.
 */
function hangingStrip(map: BodyMap, start: Vector3, length: number, sway: number, width: number) {
  const samples = path(14, (t) => map.outside(v(start.x + sway * smooth(0, 1, t), start.y - length * t, start.z), 0.02))
  // Cloth bridges hollows: once it has swung out over the chest it hangs from there.
  for (let i = 1; i < samples.length; i++) samples[i].z = Math.max(samples[i].z, samples[i - 1].z - 0.012)
  const centre = (t: number) => {
    const at = Math.min(0.9999, Math.max(0, t)) * 14
    return samples[Math.floor(at)].clone().lerp(samples[Math.floor(at) + 1], at % 1)
  }
  const block = (a: number, b: number, depth = 0.02) => {
    const geo = new BoxGeometry(1, 1, depth, 8, 2, 1)
    const pos = geo.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const t = a + (b - a) * (0.5 - pos.getY(i))
      const p = centre(t)
      const x = pos.getX(i) * width * (0.86 + 0.14 * t)
      const ripple = 0.006 * Math.cos(x * 87 + t * 4) * (0.3 + 0.7 * t)
      pos.setXYZ(i, p.x + x, p.y, p.z + pos.getZ(i) + ripple)
    }
    geo.computeVertexNormals()
    return geo
  }
  const fringe = (add: (g: CylinderGeometry) => void) => {
    const end = centre(1)
    for (let k = 0; k < 7; k++) add(new CylinderGeometry(0.0055, 0.0035, 0.046, 6).translate(end.x + (k - 3) * width * 0.146, end.y - 0.022, end.z))
  }
  return { block, fringe }
}

/** Two soft turns of cloth with folds running round them, knotted off centre. */
export function scarf(kit: Kit, wear: Wearable): void {
  const { crab, map, seat } = neckSeat(kit, wear)
  const { print, construction, surface } = kit.visual
  const bone = wear.head.bone
  const satin = surface === 'velvet'
  const turn = (drop: number, rise: number, R: number, lay: number, phase: number) => {
    const at = (u: number, w: number) => {
      const phi = TAU * u
      const open = 1 - smooth(0.25, 1.4, Math.abs(phi > PI ? phi - TAU : phi))
      const core = seat(phi, R * 0.5 + lay, drop * open)
      core.y += rise
      const out = core.clone().sub(v(map.centre.x, core.y, map.centre.z)).normalize()
      const a = TAU * w + PI
      // Three folds wind slowly round the roll, so it reads as gathered cloth and not a hose.
      const r = R * (1 + (satin ? 0.1 : 0.14) * Math.cos(3 * a + 3 * phi + phase) + 0.035 * Math.sin(11 * phi + phase))
      return core.addScaledVector(out, r * 0.72 * Math.cos(a)).add(v(0, r * Math.sin(a), 0))
    }
    kit.addWorld(bone, 'fabric', loop(at, Math.round(72 * loftDetail()), 16))
    if (print !== 'stripes') return
    // Woven stripes cross the outside of the roll at the same spacing as on the hanging ends.
    for (let i = 0; i < 16; i++) {
      const u = (i + 0.5) / 16
      kit.addWorld(bone, 'seam', surfacePatch((x, w) => {
        const p = at(u + (x - 0.5) * 0.017, 0.2 + 0.6 * w)
        const out = p.clone().sub(v(map.centre.x, p.y, map.centre.z)).normalize()
        return p.addScaledVector(out, 0.0025)
      }, v(Math.sin(TAU * u), 0, Math.cos(TAU * u)), 2, 12))
    }
  }
  // A crab's mouth is just above its collar, so both turns dip in front to leave room for the tongue.
  turn(crab ? 0.115 : 0.03, 0, 0.05, 0, 0)
  turn(crab ? 0.075 : 0, crab ? 0.02 : 0.045, 0.043, crab ? 0.034 : 0.012, 2)
  // The knot: a turn pulled over the front, with the two ends coming out from under it.
  const knot = seat(0.27, crab ? 0.088 : 0.052, crab ? 0.115 : 0.045)
  const out = knot.clone().sub(v(map.centre.x, knot.y, map.centre.z)).normalize()
  const q = lookQuaternion(out)
  for (const s of [-1, 1]) {
    const len = (s < 0 ? 0.37 : 0.29) * (crab ? 0.78 : 1)
    const strip = hangingStrip(map, knot.clone().add(v(s * 0.026, -0.012, -0.012 - s * 0.008)), len, s * 0.034, 0.098)
    const steps = s < 0 ? 10 : 8
    for (let i = 0; i < steps; i++) {
      kit.addWorld(bone, print === 'stripes' && i % 3 === 1 ? 'seam' : 'fabric', strip.block(i / steps, (i + 1) / steps))
    }
    if (construction >= 2) strip.fringe((g) => kit.addWorld(bone, print === 'stripes' ? 'seam' : 'fabric', g))
  }
  const wrap = (u: number, w: number) => {
    const a = TAU * w
    const x = (u - 0.5) * 0.112
    const r = 1 + 0.07 * Math.cos(u * PI * 6)
    const pinch = 1 - 0.24 * (2 * u - 1) ** 2
    return v(x, 0.05 * r * pinch * Math.sin(a), 0.036 * r * pinch * Math.cos(a)).applyQuaternion(q).add(knot)
  }
  kit.addWorld(bone, 'fabric', surfacePatch((u, w) => wrap(u, w + 0.5), out, 12, 16))
  for (const s of [-1, 1]) kit.addWorld(bone, 'fabric', stud(v(s * 0.05, 0, 0).applyQuaternion(q).add(knot), v(s, 0, 0).applyQuaternion(q), 0.027, 0.037, 0.01))
}

/** Kente blocks down a stole, in order: gold, green, gold, red, black, then round again. */
const KENTE: ('fabric' | 'seam' | 'soft' | '#16130f')[] = ['fabric', 'seam', 'fabric', 'soft', '#16130f', 'fabric', 'seam', 'soft']

/**
 * A kente stole: one woven band lying round the shoulders and hanging straight down the front
 * either side of the middle, in blocks of gold (main), green (trim), red (accent) and black, each
 * crossed by a narrow stripe. Construction 2 and up adds a fringe at both ends.
 */
export function stole(kit: Kit, wear: Wearable): void {
  const { crab, map, seat } = neckSeat(kit, wear)
  const bone = wear.head.bone
  const width = 0.096
  const open = crab ? 0.3 : 0.46
  const lay = (colour: (typeof KENTE)[number], g: ReturnType<typeof surfacePatch>) =>
    colour === '#16130f' ? kit.addFixedWorld(bone, colour, g) : kit.addWorld(bone, colour, g)
  // Round the shoulders the band lies flat along the collar, its outer edge lower than its inner.
  const flat = (phi: number, w: number, lift: number) => {
    const p = seat(phi, 0.016 + lift, 0.004 + w * width * (crab ? 0.78 : 0.9))
    return p
  }
  const blocks = 22
  for (let i = 0; i < blocks; i++) {
    const colour = KENTE[i % KENTE.length]
    const phi = (t: number) => open + ((i + t) / blocks) * (TAU - 2 * open)
    const facing = v(Math.sin(phi(0.5)), 0.2, Math.cos(phi(0.5)))
    lay(colour, surfacePatch((u, w) => flat(phi(u), w, 0), facing, 4, 4))
    lay(colour === 'fabric' ? '#16130f' : 'fabric', surfacePatch((u, w) => flat(phi(0.39 + 0.22 * u), w, 0.003), facing, 1, 4))
  }
  // Turned edges give the band its thickness.
  for (const w of [0, 1]) kit.addWorld(bone, 'fabric', tube(path(60, (t) => flat(open + t * (TAU - 2 * open), w, 0.001)), 0.007, 90))
  for (const s of [1, -1]) {
    const top = seat(s * open, 0.024, 0.014)
    const strip = hangingStrip(map, top, crab ? 0.29 : 0.42, 0, width)
    const steps = 12
    for (let i = 0; i < steps; i++) {
      const colour = KENTE[i % KENTE.length]
      lay(colour, strip.block(i / steps, (i + 1) / steps))
      lay(colour === 'fabric' ? '#16130f' : 'fabric', strip.block((i + 0.39) / steps, (i + 0.61) / steps, 0.023))
    }
    if (kit.visual.construction >= 2) strip.fringe((g) => kit.addWorld(bone, 'fabric', g))
  }
}

/**
 * A cape gathered into a collar band and closed by two brooches and a chain. It falls in deep
 * pleats behind the arms, clear of the shell, tail and legs, and swings with the hips. Lined in
 * the accent colour. Construction 2 adds an embroidered border and a stand-up collar, 3 a mantle
 * over the shoulders and a taller collar.
 */
export function cape(kit: Kit, wear: Wearable): void {
  const { construction: n } = kit.visual
  const { crab, seat } = neckSeat(kit, wear)
  const { torso, head, leg } = wear
  const legs = SIDES.flatMap(({ tag }) => [`thigh${tag}`, `shin${tag}`])
  const map = bodyMap(kit, wear, [torso.bone, head.bone, ...legs])
  const { centre } = map
  const ground = kit.rig.restWorldOf('footL').position.y - leg.ankle
  const spread = crab ? 1.38 : 1.42
  const grand = n >= 3
  const cols = Math.round(84 * loftDetail())
  const rows = 24
  const lay = 0.03
  // Measure the fall once per column, then pleat it.
  const heads = path(cols, (u) => seat(PI + (2 * u - 1) * spread, lay))
  const crown = Math.max(...heads.map((p) => p.y))
  const hemAt = (u: number) => ground + 0.09 + 0.11 * Math.abs(2 * u - 1) ** 5
  const flare = crab ? 0.13 : 0.17
  const reach = heads.map((p, c) => {
    const u = c / cols
    const bearing = Math.atan2(p.x - centre.x, p.z - centre.z)
    const base = Math.hypot(p.x - centre.x, p.z - centre.z)
    const behind = Math.max(0, -Math.cos(bearing))
    return Array.from({ length: rows + 1 }, (_, r) => {
      const t = r / rows
      const y = p.y + (hemAt(u) - p.y) * t
      // A lobster's tail fan spreads behind the hips.
      const tail = crab ? 0 : 0.3 * behind * smooth(0.72, 0.5, y) * smooth(0.12, 0.3, y)
      return Math.max(base + 0.022 * smooth(0, 0.14, t) + flare * t, map.radius(bearing, y) + 0.034, tail)
    })
  })
  // Cloth hangs from the widest thing above it and never folds back under.
  for (const column of reach) for (let r = 1; r <= rows; r++) column[r] = Math.max(column[r], column[r - 1] - 0.004)
  for (let pass = 0; pass < 6; pass++) {
    const old = reach.map((c) => c.slice())
    for (let c = 0; c <= cols; c++) {
      for (let r = 1; r <= rows; r++) {
        const side = (old[Math.max(0, c - 1)][r] + old[Math.min(cols, c + 1)][r]) / 2
        const fall = (old[c][r - 1] + old[c][Math.min(rows, r + 1)]) / 2
        reach[c][r] = Math.max(reach[c][r], 0.5 * side + 0.5 * fall)
      }
    }
  }
  const pleats = crab ? 8 : 6
  const at = (u: number, t: number, lift = 0) => {
    const c = Math.min(cols - 1e-4, Math.max(0, u * cols))
    const r = Math.min(rows - 1e-4, Math.max(0, t * rows))
    const [c0, r0] = [Math.floor(c), Math.floor(r)]
    const [fc, fr] = [c - c0, r - r0]
    const p = heads[c0].clone().lerp(heads[c0 + 1], fc)
    const dx = p.x - centre.x
    const dz = p.z - centre.z
    const base = Math.hypot(dx, dz)
    const out = (reach[c0][r0] * (1 - fc) + reach[c0 + 1][r0] * fc) * (1 - fr) + (reach[c0][r0 + 1] * (1 - fc) + reach[c0 + 1][r0 + 1] * fc) * fr
    // Rounded pleats with a narrow valley between them, tight at the gathers and deep at the hem.
    const wave = 0.5 + 0.5 * Math.cos((2 * u - 1) * PI * pleats)
    const deep = 0.01 + 0.052 * smooth(0.02, 0.75, t)
    const r1 = out + lift + deep * wave ** 0.7
    return v(centre.x + (dx / base) * r1, p.y + (hemAt(u) - p.y) * t, centre.z + (dz / base) * r1)
  }
  const top = heads[0].y
  const hipY = kit.rig.restWorldOf('thighL').position.y
  const weigh = (p: Vector3): [string, number][] => {
    const chest = smooth(top - 0.45, top - 0.08, p.y)
    // The hem partly follows the feet: it swings with each step and stays off the floor in a crouch.
    const kick = 0.4 * smooth(hipY + 0.08, ground, p.y)
    const left = smooth(-0.34, 0.34, p.x)
    return [[head.bone, chest], [torso.bone, (1 - chest) * (1 - kick)], ['footL', (1 - chest) * kick * left], ['footR', (1 - chest) * kick * (1 - left)]]
  }
  const add = (tone: Tone, g: ReturnType<typeof surfacePatch>) => kit.addBending(tone, g, weigh)
  const line = (tone: Tone, r: number, steps: number, point: (t: number) => Vector3) => add(tone, tube(path(steps, point), r, steps * 2))
  add('fabric', surfacePatch((u, t) => at(u, t), BACK, cols, rows))
  add('soft', surfacePatch((u, t) => at(u, t, -0.013), FRONT, cols, rows))
  const rim = n >= 2 ? 'trim' : 'fabric'
  const rimR = n >= 2 ? 0.0095 : 0.008
  line(rim, rimR, cols, (u) => at(u, 1, -0.006))
  for (const u of [0, 1]) line(rim, rimR, rows, (t) => at(u, t, -0.006))
  if (n >= 2) {
    // A flat border inside the piping, in the trim colour, with a fine cord along its inner edge.
    const w = 0.052
    const fall = crown - ground
    add('seam', surfacePatch((u, t) => at(u, 1 - (w / fall) * (1 - t), 0.0035), BACK, cols, 2))
    line('trim', 0.0038, cols, (u) => at(u, 1 - w / fall, 0.0045))
    for (const s of [0, 1]) {
      const inset = (x: number) => Math.abs(s - x * 0.028)
      add('seam', surfacePatch((x, t) => at(inset(x), t, 0.0035), v(s ? -1 : 1, 0, -0.4), 2, rows))
      line('trim', 0.0038, rows, (t) => at(inset(1), t, 0.0045))
    }
  }

  // Everything round the neck rides the upper body alone, so the collar and chain never shear.
  const neck = (tone: Tone, g: ReturnType<typeof surfacePatch>) => kit.addWorld(head.bone, tone, g)
  const clasp = crab ? 0.66 : 0.58
  const band = (phi: number, w: number, lift = 0) => seat(phi, 0.026 + lift + 0.012 * Math.sin(PI * w), 0.056 * w - 0.008)
  neck('fabric', surfacePatch((u, w) => band(clasp + u * (TAU - 2 * clasp), w), BACK, 72, 5))
  for (const w of [0, 1]) neck(n >= 2 ? 'trim' : 'fabric', tube(path(60, (u) => band(clasp + u * (TAU - 2 * clasp), w)), n >= 2 ? 0.0065 : 0.01, 96))

  if (n >= 2) {
    const tall = grand ? 0.135 : 0.075
    const turn = crab ? 1.12 : 1.5
    const stand = (u: number, w: number, lift = 0) => {
      const x = 2 * u - 1
      const p = seat(PI + x * turn, 0.034)
      p.y += tall * (1 - 0.62 * Math.abs(x) ** 3) * w
      const out = p.clone().sub(v(centre.x, p.y, centre.z)).normalize()
      return map.outside(p, 0.03).addScaledVector(out, 0.03 * w ** 1.6 + lift)
    }
    neck('fabric', surfacePatch((u, w) => stand(u, w), BACK, 40, 8))
    neck('soft', surfacePatch((u, w) => stand(u, w, -0.012), FRONT, 40, 8))
    neck('trim', tube([...path(8, (t) => stand(0, t, -0.006)), ...path(40, (u) => stand(u, 1, -0.006)).slice(1, -1), ...path(8, (t) => stand(1, 1 - t, -0.006))], 0.008, 110))
  }
  if (grand) {
    const drop = (u: number) => 0.2 + 0.018 * Math.cos((2 * u - 1) * PI * pleats)
    const mantle = (u: number, t: number, lift = 0) => at(u, t * drop(u), 0.02 + 0.012 * t + lift)
    add('fabric', surfacePatch((u, t) => mantle(u, t), BACK, cols, 8))
    add('seam', surfacePatch((u, t) => mantle(u, 0.8 + 0.2 * t, 0.0035), BACK, cols, 2))
    line('trim', 0.0085, cols, (u) => mantle(u, 1))
    line('trim', 0.0035, cols, (u) => mantle(u, 0.8, 0.0045))
  }

  // A brooch at each end of the band, and a chain slung between them.
  const pins = SIDES.map(({ s }) => {
    const p = band(s * clasp, 0.5, 0.008)
    const normal = p.clone().sub(v(centre.x, p.y, centre.z)).normalize()
    const q = lookQuaternion(normal)
    neck('trim', stud(p, normal, 0.036, 0.036, 0.013))
    neck('trim', placed(new TorusGeometry(0.031, 0.0065, 8, 24), p.clone().addScaledVector(normal, 0.009), q))
    neck('accent', stud(p.clone().addScaledVector(normal, 0.01), normal, 0.019, 0.019, 0.013))
    return p.addScaledVector(normal, 0.008)
  })
  const sag = crab ? 0.05 : 0.06
  const chain = (t: number) => {
    const p = pins[0].clone().lerp(pins[1], t)
    p.y -= sag * (1 - (2 * t - 1) ** 2)
    return map.outside(p.setZ(p.z + 0.02), 0.027)
  }
  const links = Math.max(13, Math.round(pins[0].distanceTo(pins[1]) / 0.031))
  for (let i = 1; i < links; i++) {
    const t = i / links
    const p = chain(t)
    const along = chain(t + 0.01).sub(chain(t - 0.01))
    const link = new TorusGeometry(0.0125, 0.0042, 6, 14).scale(0.78, 1.36, 1).rotateY(i % 2 ? 0.25 : PI / 2 - 0.25)
    neck('trim', placed(link, p, alongY(along)))
  }
}
