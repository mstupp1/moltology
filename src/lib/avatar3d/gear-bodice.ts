/** All hems, prints and fasteners follow the same fitted surface as the
 * garment underneath them, even where the crab's head meets its torso. */
import { TorusGeometry, type BufferGeometry, type Vector3 } from 'three'
import { plush, roundedFrame, tailFeather } from './gear-detail'
import { printFabric } from './gear-fabric'
import { Kit, SIDES, above, piping, stud, tube, v, type Tone } from './gear-kit'
import { loftDetail } from './loft'
import { surfacePatch } from './parts'
import type { Wearable } from './rig'
import { dressForm } from './tailoring'

const PI = Math.PI
const TAU = PI * 2
const FRONT = v(0, 0, 1)
const path = (n: number, point: (u: number) => Vector3) => Array.from({ length: n + 1 }, (_, i) => point(i / n))

export function bodice(kit: Kit, wear: Wearable, neck: (a: number) => number, hem: number) {
  const { motif, key, print } = kit.visual
  const { at: form, normal, weigh } = dressForm(wear, neck, hem)
  const snow = motif === 'snowman'
  const puff = motif === 'puffer'
  const hoodie = motif === 'hoodie'
  const sweater = motif === 'sweater'
  const quilt = snow ? 2 : wear.race === 'crab' ? 4 : 5
  // Quilt channels share exact rows with the stitching. Pinching the
  // snow suit in the middle makes two round lobes on either body type.
  const fill = (t: number) => {
    if (snow || puff) return (snow ? 0.075 : 0.031) * Math.abs(Math.sin(PI * quilt * t)) ** 0.64
    return (motif === 'turkey' ? 0.05 : 0.008) * Math.sin(PI * t)
  }
  const at = (a: number, t: number, lift = 0) => form(a, t, lift + fill(t))
  const add = (tone: Tone, g: BufferGeometry) => kit.addBending(tone, g, weigh)
  const cols = Math.round(64 * loftDetail())
  const height = at(0, 1).y - hem
  const radius = at(PI / 2, 0.5).x
  const band = (tone: Tone, lo: number, hi: number, lift: number, rows = 3) =>
    add(tone, surfacePatch((u, t) => at((2 * u - 1) * PI, lo + (hi - lo) * t, lift), FRONT, cols, rows))
  const edge = (tone: Tone, t: number, r: number, lift = 0.002) =>
    add(tone, piping(path(48, u => at(TAU * u, t, lift)).slice(1), r))
  const line = (tone: Tone, r: number, point: (t: number) => Vector3, steps = 14) =>
    add(tone, tube(path(steps, point), r, steps + 4))
  const snap = (tone: Tone, a: number, t: number, r: number, lift = 0.012) =>
    add(tone, stud(at(a, t, lift), normal(a, t), r, r, r * 0.62))
  const patch = (tone: Tone, point: (u: number, t: number) => Vector3, nx = 8, ny = 10) =>
    add(tone, surfacePatch(point, FRONT, nx, ny))

  band('fabric', 0, 1, 0, puff ? quilt * 8 : snow ? 36 : 22)
  for (const t of [0, 1]) {
    add('fabric', surfacePatch((u, d) => at(TAU * u, t, -0.106 * d), v(0, t * 2 - 1, 0), cols, 2))
  }
  if (print) printFabric(print, (a, t, lift) => at(a, 0.1 + 0.81 * t, lift), add, radius, height * 0.81)
  edge('fabric', 0, 0.008)
  edge(motif === 'tank' ? 'seam' : 'fabric', 1, 0.011)

  if (motif === 'tank') {
    for (const { s } of SIDES) {
      patch('seam', (u, t) => at(s * (1.06 + u * 0.23 + t * 0.29), t, 0.004))
      line('soft', 0.005, t => at(s * (1.03 + t * 0.29), t, 0.007))
    }
    band('seam', 0.59, 0.68, 0.006)
    band('soft', 0.71, 0.745, 0.006)
    edge('seam', 0.043, 0.004)
  }

  if (hoodie || sweater || puff) {
    band('fabric', 0, 0.114, 0.009, 6)
    edge('fabric', 0.108, 0.007, 0.009)
    edge('fabric', 0.96, puff ? 0.03 : 0.016, 0.009)
  }
  if (sweater) {
    // Ribbing around the neck, and interwoven cables all the way round the plain knit.
    for (let i = 0; i < 48; i++) {
      const a = TAU * i / 48
      line('fabric', 0.004, t => at(a, 0.916 + 0.077 * t, 0.021), 3)
    }
    if (!print) {
      for (let i = 0; i < 10; i++) {
        const a = i * TAU / 10
        for (const { s } of SIDES) {
          line('fabric', 0.013, t => at(a + s * 0.088 * Math.sin(TAU * 3 * t),
            0.11 + t * 0.8, 0.012 + s * 0.009 * Math.cos(TAU * 3 * t)), 28)
          line('seam', 0.003, t => at(a + s * 0.17, 0.11 + 0.8 * t, 0.003), 8)
        }
      }
    }
    if (key === 'snowflake-sweater') {
      band('seam', 0.385, 0.72, 0.008, 8)
      for (let j = 0; j < 12; j++) {
        for (let i = 0; i < 3; i++) {
          const a = i * PI / 3
          line('fabric', 0.005, t => at(j * TAU / 12 + 0.133 * (2 * t - 1) * Math.cos(a),
            0.55 + 0.143 * (2 * t - 1) * Math.sin(a), 0.014), 5)
        }
      }
    }
  }

  if (hoodie || puff) {
    // A hood lying down the back: a full pouch of cloth slouching to a rounded point between the
    // shoulder blades, with the opening rolled over at the neck.
    const hood = (u: number, t: number) => {
      const x = 2 * u - 1
      const round = Math.max(0, 1 - x * x) ** 0.6
      const low = 0.3 + 0.56 * Math.abs(x) ** 2.4
      return form(PI + x * 1.32, low + t * (1.01 - low), 0.02 + (puff ? 0.016 : 0) + round * (0.012 + 0.125 * Math.sin(PI * t ** 0.62) ** 0.8 + 0.035 * t))
    }
    add('fabric', surfacePatch(hood, v(0, 0, -1), 32, 16))
    line('fabric', 0.013, u => hood(u, 0), 36)
    line('fabric', 0.034, u => hood(u, 1), 36)
    // The turned edge of the opening, and the centre seam it was sewn along.
    line('seam', 0.0045, u => hood(u, 0.86), 36)
    line('seam', 0.0045, t => hood(0.5, 0.04 + 0.82 * t))
    const zip = key === 'zip-hoodie'
    if (puff || zip) {
      const h = zip ? 0.56 : 1
      // On a quilted jacket the zip runs straight down a placket instead of dipping into each channel.
      const front = (t: number, lift: number) => (puff ? form(0, t, 0.031 + lift) : at(0, t, lift))
      if (puff) {
        const placket = (u: number, t: number) => form((u - 0.5) * 0.2, t, 0.034 - 0.03 * (2 * u - 1) ** 4)
        patch('fabric', placket, 8, 12)
        for (const u of [0.06, 0.94]) line('fabric', 0.005, t => placket(u, t))
      }
      line('dark', 0.013, t => front(t * h, 0.009), 24)
      line('trim', 0.005, t => front(t * h, 0.021), 24)
      const p = front(h - 0.056, 0.034)
      add('trim', roundedFrame(0.021, 0.043, 0.008, 0.005).translate(p.x, p.y, p.z))
      if (zip) patch('dark', (u, t) => at((u - 0.5) * 0.67 * t, h + (1 - h) * t, 0.008))
    }
    for (const { s } of SIDES) {
      if (hoodie) {
        const pocket = (u: number, t: number) =>
          at(s * ((zip ? 0.089 : 0) + u * (0.79 - 0.306 * t)), 0.126 + 0.32 * t, 0.009 + 0.011 * Math.sin(u * PI))
        patch('fabric', pocket)
        line('fabric', 0.013, t => pocket(1, t))
        line('fabric', 0.007, u => pocket(u, 1))
        const cord = (t: number) => at(s * (0.38 - t * 0.069 + 0.025 * Math.sin(5 * t)), 0.91 - t * (0.343 + s * 0.035), 0.022)
        snap('trim', s * 0.38, 0.91, 0.017, 0.018)
        line('soft', 0.007, cord)
        line('trim', 0.009, t => cord(0.9 + 0.17 * t), 4)
      } else {
        line('dark', 0.009, t => at(s * (0.51 + t * 0.34), 0.185 + 0.301 * t, 0.006), 20)
        snap('trim', s * 0.85, 0.486, 0.01)
      }
    }
  }

  if (motif === 'wrap' || motif === 'robe' || motif === 'shirt') {
    const shirt = motif === 'shirt'
    const fold = shirt ? 0.698 : 0.53
    patch(motif === 'robe' ? 'dark' : 'soft', (u, t) => at((u - 0.5) * t * 0.93, fold + t * (1 - fold), 0.009))
    for (const { s } of SIDES) {
      const lapel = (u: number, t: number) => {
        const angle = 0.455 * t + u * (shirt ? 0.346 * t ** 0.51 : 0.101)
        const y = fold + (1 - fold) * t - (shirt ? 0.237 * (1 - Math.abs(2 * t - 1)) * u : 0)
        return at(s * angle, y, 0.014 + 0.023 * Math.sin(PI * u))
      }
      patch('fabric', lapel)
      line(shirt ? 'fabric' : 'seam', 0.008, t => lapel(0, t))
      line(shirt ? 'seam' : 'fabric', 0.005, t => lapel(1, t))
    }
    if (shirt) {
      line('fabric', 0.012, t => at(0, fold * t, 0.009))
      for (const t of [0.13, 0.37, 0.61]) snap('seam', 0, t, 0.013, 0.021)
    } else {
      const robe = motif === 'robe'
      line('seam', 0.012, t => at(robe ? 0 : -0.79 * (1 - t), t * fold, 0.011))
      band('seam', 0.166, 0.265, 0.017)
      edge('seam', 0.2, 0.011, 0.023)
      snap('seam', -0.61, 0.21, 0.028, 0.034)
      for (const { s } of SIDES) {
        const p = at(-0.61, 0.21, 0.047)
        const tie = (t: number) => p.clone().add(v(s * 0.05 * t, -(0.171 + s * 0.03) * t, 0.028 * Math.sin(t * PI)))
        line('seam', 0.008, tie)
        line('trim', 0.012, t => tie(0.86 + 0.14 * t), 4)
      }
    }
  }

  if (motif === 'divesuit') {
    diveLegs(kit, wear)
    band('trim', 0.763, 1, 0.022, 8)
    edge('trim', 0.985, 0.021, 0.028)
    edge('dark', 0.766, 0.011, 0.023)
    band('dark', 0.082, 0.19, 0.009)
    for (let i = 0; i < 16; i++) snap('dark', TAU * i / 16, 0.86, 0.012, 0.027)
    snap('trim', 0, 0.48, 0.061, 0.009)
    snap('dark', 0, 0.48, 0.046, 0.025)
    snap('accent', 0, 0.48, 0.031, 0.038)
  }
  if (motif === 'santa') {
    add('soft', plush(path(48, u => at(TAU * u, 0.94, 0.015)).slice(1), 0.035, true))
    add('soft', plush(path(16, t => at(0, t, 0.009)), 0.029))
    for (const t of [0.19, 0.45, 0.72]) snap('dark', 0, t, 0.018, 0.042)
  }
  if (motif === 'elf' || motif === 'pilgrim') {
    const elf = motif === 'elf'
    const collar = (u: number, t: number) => {
      const a = (u * 2 - 1) * (PI - 0.063) + PI
      const drop = elf ? 0.11 + 0.23 * (1 - Math.abs((u * 10 % 1) * 2 - 1)) : 0.203 + 0.075 * Math.cos(a)
      return at(a, 1 - t * drop, 0.009 + 0.015 * t)
    }
    add(elf ? 'seam' : 'soft', surfacePatch(collar, v(0, 0, -1), 80, 7))
    line(elf ? 'seam' : 'soft', 0.006, u => collar(u, 1), 80)
    for (const t of [0.36, 0.56, 0.76]) snap('trim', 0, t, 0.013)
    if (elf) {
      band('dark', 0.088, 0.28, 0.009)
      const p = at(0, 0.183, 0.022)
      add('soft', roundedFrame(0.094, 0.069, 0.015, 0.009).translate(0, p.y, p.z))
    }
  }
  if (snow) {
    for (const t of [0.23, 0.49, 0.763]) snap('dark', 0, t, 0.024, t === 0.49 ? 0.043 : 0.009)
  }
  if (motif === 'turkey') {
    // Root the fan outside the roundest part of the back, so no feather passes through the shell.
    const root = at(PI, 0.13, 0.066)
    const origin = v(root.x, root.y, Math.min(root.z, at(PI, 0.8, wear.race === 'crab' ? 0.03 : 0).z))
    for (let i = -5; i <= 5; i++) {
      const { vane, band, tip, shaft } = tailFeather(0.874 - 0.006 * i * i, 0.093)
      const mount = (tone: Tone, geo: BufferGeometry) =>
        kit.addWorld(wear.torso.bone, tone, geo.rotateZ(i * 0.224).rotateX(wear.race === 'crab' ? -0.2 : -0.38).translate(origin.x, origin.y, origin.z - Math.abs(i) * 0.008))
      mount('fabric', vane)
      mount('seam', band)
      mount('soft', tip)
      mount('seam', shaft)
    }
    for (let row = 0; row < 3; row++) {
      for (let i = -3; i <= 3; i++) {
        const a = (i + (row % 2) * 0.5) * 0.32
        const t = 0.24 + row * 0.242
        add(row === 2 ? 'seam' : 'fabric', stud(at(a, t, 0.005), normal(a, t), 0.058, 0.063, 0.016))
      }
    }
  }
  return (phi: number) => at(phi, 0, -0.004)
}

function diveLegs(kit: Kit, wear: Wearable) {
  const { construction: n } = kit.visual
  const { shin, radius } = wear.leg
  for (const { tag } of SIDES) {
    kit.puff(`thigh${tag}`, 'fabric', () => 0.03)
    kit.puff(`shin${tag}`, 'fabric', (p) => 0.03 * above(p.y, -shin * 0.84, 0.02))
    const seal = new TorusGeometry(radius * 1.05 + 0.03, 0.018, 8, 28)
    seal.rotateX(Math.PI / 2)
    seal.translate(0, -shin * 0.8, 0)
    kit.add(`shin${tag}`, 'dark', seal)
    if (n >= 2) {
      // Knee pads in dark leather.
      kit.puff(`shin${tag}`, 'dark', (p, _w, nm) => 0.044 * Math.min(above(p.y, -shin * 0.22, 0.03), above(nm.z, 0.1, 0.3)))
    }
  }
}
