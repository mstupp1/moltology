/**
 * Handheld items are modelled upright about the point the claw holds. The
 * grip below follows the wrist and keeps the thumb on the object.
 */
import {
  BufferGeometry, ConeGeometry, CylinderGeometry, Euler, ExtrudeGeometry, Group,
  LatheGeometry, OctahedronGeometry, Quaternion, Shape, SphereGeometry, TorusGeometry, Vector2,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Prop } from '../gear/types'
import { Kit, tube, v, type Tone, type Fixed } from './gear-kit'
import { loft, uprightFrame } from './loft'
import { taperedTube } from './parts'
import type { Wearable } from './rig'

/** Dimensions are fractions of a claw, so its grip and all details scale together. */
type Add = (tone: Tone | Fixed, geo: BufferGeometry, x?: number, y?: number, z?: number) => void

/** A rounded panel with independent corner radius and depth. */
function panel(w: number, h: number, d: number, r: number, segments = 2) {
  const thick = Math.max(2 * r, d)
  return new RoundedBoxGeometry(w, h, thick, segments, r).scale(1, 1, d / thick)
}

const lathe = (profile: [number, number][], segments = 32) =>
  new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), segments)
const band = (r: number, thickness: number) => new TorusGeometry(r, thickness, 8, 32).rotateX(Math.PI / 2)
const disc = (r: number, d: number) => new CylinderGeometry(r, r, d, 20).rotateX(Math.PI / 2)

const BUILDS: Record<Prop, (add: Add, kit: Kit) => void> = {
  dreidel: (add) => {
    // A square top with bevelled silver shoulders, a raised border on
    // each face, a turned stem and a small metal point.
    add('paint', panel(0.212, 0.18, 0.212, 0.014), 0, 0.095)
    add('paint', new ConeGeometry(0.14, 0.12, 4).rotateY(Math.PI / 4).rotateX(Math.PI), 0, -0.046)
    add('trim', panel(0.208, 0.021, 0.208, 0.009), 0, 0.187)
    add('trim', panel(0.202, 0.017, 0.202, 0.008), 0, 0.011)
    add('trim', lathe([[0.051, 0.195], [0.045, 0.207], [0.021, 0.214], [0.02, 0.285], [0.015, 0.29], [0, 0.29]], 20))
    add('trim', new SphereGeometry(0.015, 12, 8), 0, -0.095)
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2
      const face = (tone: Tone, w: number, r: number, turn = 0) =>
        add(tone, panel(w, w, 0.005, 0.009, 1).rotateZ(turn).translate(0, 0, r).rotateY(a), 0, 0.1)
      face('trim', 0.128, 0.107)
      face('paint', 0.111, 0.11)
      face('paper', 0.06, 0.114, Math.PI / 4)
    }
  },
  kinara: (add) => {
    const w = 0.7
    // A wooden kinara held up level: seven candles, three red on the left, one black in the
    // middle, three green on the right, the middle set highest, all lit.
    add('paint', panel(w, 0.056, 0.11, 0.009), 0, 0.063)
    add('trim', panel(w + 0.002, 0.008, 0.112, 0.004), 0, 0.073)
    add('paint', panel(0.218, 0.093, 0.092, 0.014), 0, 0.014)
    add('paint', panel(0.308, 0.036, 0.164, 0.012), 0, -0.036)
    add('trim', panel(0.287, 0.017, 0.15, 0.006), 0, -0.013)
    const colours = ['#b3202c', '#b3202c', '#b3202c', '#19171c', '#1f7a3e', '#1f7a3e', '#1f7a3e'] as const
    colours.forEach((colour, i) => {
      const x = (i - 3) * (w / 7.4)
      const lift = (3 - Math.abs(i - 3)) * w * 0.035
      add('paint', new CylinderGeometry(w * 0.03, w * 0.035, lift + w * 0.04, 10), x, w * 0.16 + (lift + w * 0.04) / 2, 0)
      const cupY = w * 0.2 + lift
      add('trim', new CylinderGeometry(w * 0.035, w * 0.028, w * 0.035, 12), x, cupY, 0)
      add(colour, new CylinderGeometry(w * 0.02, w * 0.02, w * 0.2, 10), x, cupY + w * 0.115, 0)
      add(colour, new CylinderGeometry(0.002, 0.002, 0.012, 6), x, cupY + 0.156)
      const flame = lathe([[0, 0], [0.01, 0.006], [0.012, 0.016], [0.009, 0.029], [0, 0.045]], 10)
      add('accent', flame.rotateZ(0.08 * Math.cos(i)), x, cupY + 0.16)
    })
  },
  clipboard: (add) => {
    add('paint', panel(0.319, 0.458, 0.024, 0.018), 0, 0.105)
    add('paper', panel(0.289, 0.39, 0.011, 0.007), 0, 0.099, 0.015)
    const ink = '#395066'
    add(ink, panel(0.173, 0.023, 0.003, 0.007), -0.036, 0.23, 0.022)
    for (let i = 0; i < 4; i++) {
      const y = 0.166 - i * 0.065
      add('trim', panel(0.036, 0.036, 0.004, 0.006), -0.102, y, 0.023)
      add('paper', panel(0.027, 0.027, 0.002, 0.005), -0.102, y, 0.025)
      if (i < 2) add('#168775', tube([v(-0.117, y, 0), v(-0.105, y - 0.01, 0), v(-0.08, y + 0.019, 0)], 0.005, 11), 0, 0, 0.028)
      add(ink, panel(0.164 - i * 0.009, 0.01, 0.003, 0.004, 1), 0.032 - i * 0.0045, y + 0.009, 0.022)
      add('seam', panel(0.102 + i * 0.012, 0.007, 0.003, 0.003, 1), 0.001 + i * 0.006, y - 0.01, 0.022)
    }
    // Rolled hinge, spring clip and the hanging eye on top.
    add('trim', panel(0.148, 0.058, 0.026, 0.011), 0, 0.303, 0.02)
    add('trim', new TorusGeometry(0.025, 0.009, 8, 22), 0, 0.332, 0.017)
    add('seam', new CylinderGeometry(0.011, 0.011, 0.157, 16).rotateZ(Math.PI / 2), 0, 0.281, 0.034)
    for (const x of [-0.051, 0.051]) add(ink, disc(0.008, 0.006), x, 0.312, 0.033)
  },
  can: (add) => {
    // A drawn aluminium can with a rolled foot, tapered shoulder, recessed lid and pull tab.
    add('aluminium', lathe([
      [0, -0.096], [0.088, -0.096], [0.096, -0.108], [0.106, -0.108],
      [0.114, -0.099], [0.129, -0.083], [0.131, -0.071], [0.131, 0.249],
      [0.128, 0.26], [0.11, 0.285], [0.11, 0.3], [0.099, 0.3], [0.093, 0.29], [0, 0.29],
    ], 40))
    add('aluminium', band(0.107, 0.007), 0, 0.3)
    add('aluminium', band(0.085, 0.002), 0, 0.291)
    add('trim', new CylinderGeometry(0.034, 0.034, 0.002, 24).scale(1, 1, 0.76), 0, 0.291, 0.049)
    add('aluminium', band(0.021, 0.008).scale(1, 0.52, 1.5), 0, 0.298, -0.022)
    add('aluminium', new CylinderGeometry(0.012, 0.012, 0.008, 16), 0, 0.298, 0.008)
    // A curved wrap. Keep the graphic clear of the metal rims.
    add('paint', new CylinderGeometry(0.132, 0.132, 0.327, 40, 1, true), 0, 0.089)
    const stripe = (y: number, h: number, tone: Tone) => {
      const geo = new CylinderGeometry(0.133, 0.133, h, 40, 1, true)
      const p = geo.getAttribute('position')
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.28 * p.getX(i))
      add(tone, geo, 0, y)
    }
    stripe(0.1, 0.089, 'paper')
    stripe(0.039, 0.008, 'seam')
    stripe(0.164, 0.012, 'paper')
    add('trim', disc(0.062, 0.015), 0, 0.1, 0.13)
    for (let i = -1; i <= 1; i++) {
      add('paper', panel(0.013, i ? 0.045 : 0.079, 0.006, 0.006, 1).rotateZ(-0.33), i * 0.025, 0.1, 0.139)
    }
  },
  controller: (add) => {
    // A single housing flowing from one grip into the other. Each key
    // pairs the lower edge of the handle with the shoulder above it.
    const half = [
      [0, 0.02, 0.19, 0.049], [0.069, 0.012, 0.191, 0.051],
      [0.113, -0.017, 0.197, 0.052], [0.15, -0.073, 0.193, 0.054],
      [0.187, -0.096, 0.171, 0.052], [0.211, -0.09, 0.112, 0.044],
      [0.233, -0.07, 0.036, 0.029], [0.242, -0.03, -0.03, 0],
    ].map(([d, bottom, top, depth]) => {
      const r = (top - bottom) / 2
      const ratio = r ? depth / r : 0.5
      return { d, r, x: -(top + bottom) / 2, n: 3.5, front: ratio, back: ratio }
    })
    const keys = [...half.slice(1).reverse().map(k => ({ ...k, d: -k.d })), ...half]
    add('paint', loft({ keys, frame: uprightFrame, rows: 48, radial: 28 }).geometry.rotateZ(-Math.PI / 2))
    const rubber = '#11151e'
    for (const side of [-1, 1]) {
      add(rubber, panel(0.097, 0.034, 0.078, 0.016).rotateZ(-0.08 * side), side * 0.13, 0.19, -0.011)
      // Recess, stem, rubber cap and a coloured collar on both thumbsticks.
      const x = side * 0.063
      add(rubber, disc(0.041, 0.018), x, 0.063, 0.047)
      add('trim', disc(0.028, 0.015), x, 0.063, 0.059)
      add(rubber, disc(0.032, 0.016), x, 0.063, 0.071)
      add('paint', new TorusGeometry(0.026, 0.005, 6, 18), x, 0.063, 0.078)
    }
    add(rubber, panel(0.157, 0.061, 0.016, 0.015), 0, 0.147, 0.046)
    add('accent', panel(0.12, 0.011, 0.005, 0.005), 0, 0.165, 0.055)
    add(rubber, disc(0.05, 0.022), -0.144, 0.123, 0.04)
    for (const a of [0, Math.PI / 2]) add('seam', panel(0.082, 0.026, 0.013, 0.005).rotateZ(a), -0.144, 0.123, 0.055)
    for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      const x = 0.144 + 0.034 * dx
      const y = 0.123 + 0.034 * dy
      add(rubber, disc(0.021, 0.021), x, y, 0.043)
      add('seam', disc(0.015, 0.014), x, y, 0.055)
    }
  },
  tea_cup: (add) => {
    // Glazed stoneware with a foot ring and a dished saucer.
    add('paint', lathe([
      [0, -0.051], [0.117, -0.051], [0.178, -0.043], [0.217, -0.021],
      [0.222, -0.014], [0.218, -0.008], [0.178, -0.021], [0.126, -0.029], [0, -0.029],
    ]))
    add('seam', band(0.202, 0.003), 0, -0.012)
    add('paint', lathe([
      [0, -0.026], [0.074, -0.026], [0.078, -0.015], [0.099, 0.004],
      [0.121, 0.053], [0.128, 0.11], [0.128, 0.133], [0.124, 0.138],
      [0.117, 0.135], [0.111, 0.08], [0.091, 0.018], [0, 0.004],
    ]))
    add('seam', band(0.124, 0.006), 0, 0.133)
    add('seam', band(0.127, 0.003), 0, 0.111)
    add('paint', tube([v(0.119, 0.108, 0), v(0.173, 0.11, 0), v(0.188, 0.08, 0), v(0.155, 0.037, 0), v(0.106, 0.025, 0)], 0.012, 36))
    add('paper', lathe([[0.118, 0.101], [0.109, 0.098], [0, 0.098]]))
    // A single leaf painted on the front of the cup.
    for (const side of [-1, 1]) {
      add('seam', new SphereGeometry(1, 12, 8).scale(0.01, 0.027, 0.003).rotateZ(-side * 0.65)
        .rotateX(0.2).rotateY(side * 0.16), side * 0.017, 0.062, 0.122)
    }
  },
  watering_can: (add) => {
    add('paint', lathe([
      [0, -0.048], [0.131, -0.048], [0.146, -0.042], [0.149, -0.026],
      [0.135, 0.188], [0.131, 0.197], [0.123, 0.197], [0.135, -0.024], [0, -0.024],
    ]))
    add('trim', band(0.13, 0.008), 0, 0.196)
    add('trim', band(0.146, 0.005), 0, -0.024)
    // The hoop meets the rim at both ends. The spout turns out to one
    // side so a head-on shot can see the spray rose and the stem.
    add('paint', new TorusGeometry(0.129, 0.017, 10, 28, Math.PI), 0, 0.194)
    const aim = new Quaternion().setFromUnitVectors(v(0, 1, 0), v(0.85, 0.81, 0.33).normalize())
    const rose: Add = (tone, geo, x = 0, y = 0, z = 0) => {
      add(tone, geo.translate(x, y, z).applyQuaternion(aim), 0.09, 0.004, 0.025)
    }
    rose('paint', new CylinderGeometry(0.017, 0.039, 0.307, 18), 0, 0.1535)
    rose('trim', lathe([[0.02, 0.28], [0.022, 0.306], [0.049, 0.325], [0.053, 0.34], [0, 0.34]], 24))
    rose('paint', new CylinderGeometry(0.006, 0.006, 0.004, 8), 0, 0.34)
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4
      rose('paint', new CylinderGeometry(0.005, 0.005, 0.004, 8), 0.031 * Math.cos(a), 0.34, 0.031 * Math.sin(a))
    }
    add('trim', disc(0.052, 0.018), 0, 0.053, 0.144)
    add('seam', disc(0.041, 0.003), 0, 0.053, 0.153)
    for (const side of [-1, 1]) {
      add('paper', new SphereGeometry(1, 14, 9).scale(0.016, 0.038, 0.006)
        .rotateZ(-side * 0.82), side * 0.025, 0.128, 0.141)
    }
  },
  book: (add, kit) => {
    const tome = kit.visual.construction > 1
    const d = tome ? 0.065 : 0.047
    const y = 0.104
    // Raised boards over a slightly recessed block of deckled pages.
    for (const side of [-1, 1]) {
      add('paint', panel(0.321, 0.422, 0.02, 0.012), 0, y, side * d)
      add('trim', panel(0.31, 0.036, 0.005, 0.003, 1), 0, y + 0.113, side * (d + 0.011))
    }
    add('paper', panel(0.297, 0.397, d * 2 - 0.019, 0.009), 0.003, y)
    for (const z of [-0.5, 0, 0.5]) {
      add('#e1c197', panel(0.283, 0.399, 0.002, 0.001, 1), 0.011, y, z * d)
    }
    // Rounded spine, raised bands and a fabric page marker.
    add('paint', new CylinderGeometry(d + 0.009, d + 0.009, 0.418, 24).scale(0.47, 1, 1), -0.145, y)
    for (const dy of [-0.165, -0.133, 0.113, 0.16]) {
      add('trim', new CylinderGeometry(d + 0.012, d + 0.012, 0.011, 24).scale(0.5, 1, 1), -0.145, y + dy)
    }
    add('seam', panel(0.035, 0.082, 0.006, 0.002, 1).rotateZ(-0.08), 0.078, y - 0.216, 0)
    // A stamped shell on the cover, with a separate gilt border on the tome.
    const z = d + 0.011
    for (const side of [-1, 1]) {
      if (tome) {
        add('trim', panel(0.005, 0.367, 0.004, 0.002, 1), 0.014 + side * 0.119, y, z)
        add('trim', panel(0.24, 0.005, 0.004, 0.002, 1), 0.014, y + side * 0.182, z)
      }
    }
    for (let i = -2; i <= 2; i++) {
      const a = i * 0.43
      add('trim', new SphereGeometry(1, 12, 8).scale(0.012, 0.051 - Math.abs(i) * 0.004, 0.005)
        .translate(0, 0.058, 0).rotateZ(a), 0.014, y - 0.076, z)
    }
    add('trim', panel(0.055, 0.012, 0.005, 0.005), 0.014, y - 0.08, z)
  },
  phone: (add) => {
    const y = 0.095
    // Metal rail with separate volume keys. The dark glass wraps around
    // the display, leaving a narrow bezel and a recessed speaker.
    add('trim', panel(0.238, 0.43, 0.039, 0.035, 3), 0, y)
    add('paint', panel(0.231, 0.425, 0.018, 0.033, 3), 0, y, 0.014)
    add('paint', panel(0.231, 0.425, 0.018, 0.033, 3), 0, y, -0.014)
    add('#3c2e59', panel(0.208, 0.398, 0.005, 0.024), 0, y, 0.023)
    add('paint', panel(0.071, 0.015, 0.003, 0.007), 0, y + 0.179, 0.026)
    for (const dy of [0.083, 0.023]) add('trim', panel(0.012, 0.049, 0.016, 0.005, 1), -0.119, y + dy)
    add('trim', panel(0.012, 0.07, 0.018, 0.005, 1), 0.119, y + 0.063)
    // A conversation that still reads on a thumbnail. No baked-in text.
    const bubble = (right: boolean, w: number, dy: number) => {
      const side = right ? 1 : -1
      const tone = right ? 'accent' : '#fff3fc'
      add(tone, panel(w, 0.057, 0.003, 0.022), side * (0.089 - w / 2), y + dy, 0.027)
      add(tone, new ConeGeometry(0.014, 0.025, 3).scale(1, 1, 0.09).rotateZ(side * -2.49), side * 0.078, y + dy - 0.022, 0.027)
    }
    bubble(false, 0.137, 0.107)
    bubble(true, 0.109, 0.032)
    bubble(false, 0.091, -0.043)
    for (let i = 0; i < 3; i++) add('paint', disc(0.0076, 0.002), -0.065 + i * 0.021, y - 0.043, 0.029)
    add('accent', disc(0.018, 0.002), 0.066, y - 0.133, 0.027)
    add('paint', panel(0.118, 0.031, 0.003, 0.014), -0.026, y - 0.133, 0.027)
    add('#fff3fc', panel(0.075, 0.005, 0.002, 0.002, 1), 0, y - 0.178, 0.027)
    // Two glass lenses and a flash on the reverse for over-the-shoulder shots.
    add('#3c2e59', panel(0.096, 0.106, 0.011, 0.022), -0.052, y + 0.14, -0.024)
    for (const side of [-1, 1]) {
      const x = -0.052 + side * 0.019
      const dy = y + 0.14 + side * 0.023
      add('trim', disc(0.024, 0.01), x, dy, -0.032)
      add('paint', disc(0.019, 0.006), x, dy, -0.037)
      add('#3c2e59', disc(0.011, 0.003), x, dy, -0.04)
    }
    add('#fff3fc', disc(0.009, 0.004), -0.075, y + 0.168, -0.031)
  },
  marshmallow_stick: (add) => {
    const tilt = 0.35
    add('paint', new CylinderGeometry(0.011, 0.016, 1.22, 12).translate(0, 0.54, 0).rotateX(tilt))
    const top = lathe([[0.092, -0.026], [0.09, 0.051], [0.078, 0.069], [0.064, 0.071], [0, 0.069]], 24)
    const toast = lathe([[0, -0.07], [0.066, -0.07], [0.082, -0.066], [0.091, -0.05], [0.092, -0.026]], 24)
    add('paper', top.translate(0, 1.047, 0).rotateX(tilt))
    add('#c47b3c', toast.translate(0, 1.047, 0).rotateX(tilt))
  },
  lantern: (add, kit) => {
    const jelly = kit.visual.construction > 1
    // The top of the swinging bail is the grip point.
    add('trim', new TorusGeometry(0.101, 0.009, 8, 32, Math.PI), 0, -0.099)
    for (const side of [-1, 1]) {
      add('trim', disc(0.018, 0.04), side * 0.101, -0.102)
      add('paint', disc(0.009, 0.005), side * 0.101, -0.102, 0.021)
    }
    add('paint', lathe([
      [0, -0.126], [0.117, -0.126], [0.115, -0.115], [0.095, -0.098],
      [0.061, -0.087], [0.057, -0.073], [0.044, -0.064], [0, -0.064],
    ]))
    add('paint', lathe([
      [0, -0.36], [0.115, -0.36], [0.118, -0.349], [0.099, -0.313], [0, -0.313],
    ]))
    for (const h of [-0.122, -0.32]) add('trim', band(0.109, 0.009), 0, h)
    add('glass', lathe([[0.088, -0.324], [0.099, -0.295], [0.101, -0.25], [0.089, -0.127], [0.085, -0.115]]))
    for (let i = 0; i < 4; i++) {
      const a = (i + 0.5) * Math.PI / 2
      add('trim', new CylinderGeometry(0.006, 0.006, 0.2, 8), Math.cos(a) * 0.107, -0.223, Math.sin(a) * 0.107)
    }
    if (jelly) {
      // Rounded bell, scalloped skirt and five curling oral arms, all
      // kept inside the glass even when the lantern is seen in profile.
      add('accent', lathe([[0, -0.203], [0.061, -0.209], [0.058, -0.184], [0.044, -0.166], [0.026, -0.155], [0, -0.152]]))
      for (let i = 0; i < 10; i++) {
        const a = 0.2 * Math.PI * i
        add('paper', new SphereGeometry(0.017, 8, 6).scale(1, 0.7, 1), Math.cos(a) * 0.047, -0.204, Math.sin(a) * 0.047)
      }
      for (let i = -2; i <= 2; i++) {
        const x = i * 0.021
        const z = Math.cos(i * 2.4) * 0.018
        add('accent', taperedTube([v(x, -0.193, z), v(x - 0.009, -0.228, z), v(x + 0.008, -0.258, z),
          v(x - 0.004, -0.298 + Math.abs(i) * 0.01, z)], 0.008, 0.002, 18))
      }
    } else {
      add('trim', new CylinderGeometry(0.022, 0.037, 0.029, 20), 0, -0.303)
      add('accent', lathe([[0, -0.295], [0.029, -0.287], [0.044, -0.26], [0.043, -0.23], [0.016, -0.184], [0, -0.16]]))
    }
  },
  staff: (add) => {
    // Driftwood bows near the crown, splitting into two slender branches
    // that cradle a pearl. Keep the shaft straight through the fingers.
    add('paint', taperedTube([
      v(0, -0.508, 0), v(0, 0, 0), v(-0.012, 0.25, 0),
      v(0.028, 0.52, 0.025), v(0, 0.708, 0), v(-0.031, 0.799, 0),
    ], 0.036, 0.05, 42))
    for (const side of [-1, 1]) {
      add('paint', taperedTube([
        v(0, 0.682, 0), v(side * 0.039, 0.77, side * 0.027), v(side * 0.107, 0.856, 0),
        v(side * 0.109, 0.936, -0.013), v(side * 0.067, 1 + side * 0.032, -0.019),
      ], 0.042, 0.009, 30))
    }
    add('accent', new SphereGeometry(0.085, 24, 16), 0, 0.904, 0)
    add('trim', band(0.051, 0.012), -0.023, 0.771)
    add('trim', band(0.042, 0.007), -0.005, 0.724)
    add('trim', new CylinderGeometry(0.036, 0.026, 0.087, 16), 0, -0.476)
    for (let i = 0; i < 5; i++) add('soft', band(0.037, 0.009).rotateZ(0.1), 0, -0.105 - i * 0.017)
    for (const y of [-0.19, -0.087]) add('trim', band(0.037, 0.008), 0, y)
  },
  sceptre: (add) => {
    add('trim', lathe([
      [0, -0.177], [0.019, -0.177], [0.032, -0.157], [0.029, -0.127],
      [0.02, 0.135], [0.031, 0.265], [0.059, 0.314], [0, 0.349],
    ], 24))
    for (const y of [-0.121, 0.128, 0.272]) add('trim', band(0.031, 0.009), 0, y)
    add('trim', new SphereGeometry(0.085, 24, 16), 0, 0.374)
    add('paint', band(0.083, 0.012), 0, 0.374)
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4
      add('trim', new SphereGeometry(0.013, 10, 6), Math.cos(a) * 0.089, 0.374, Math.sin(a) * 0.089)
    }
    add('trim', band(0.039, 0.01), 0, 0.451)
    add('accent', new OctahedronGeometry(0.055).scale(0.9, 1.25, 0.9).rotateY(0.52), 0, 0.491)
  },
  mug: (add, kit) => {
    const peppermint = kit.visual.key.startsWith('peppermint-cocoa')
    add('paint', lathe([
      [0, -0.061], [0.087, -0.061], [0.09, -0.069], [0.105, -0.069],
      [0.119, -0.062], [0.127, -0.044], [0.131, 0.159], [0.132, 0.173],
      [0.128, 0.18], [0.119, 0.181], [0.114, 0.175], [0.111, -0.025],
      [0.099, -0.043], [0, -0.043],
    ], 40))
    add('paint', tube([v(0.116, 0.129, 0), v(0.193, 0.137, 0), v(0.221, 0.103, 0),
      v(0.209, 0.041, 0), v(0.17, 0.002, 0), v(0.116, -0.008, 0)], 0.021, 42))
    add('seam', band(0.129, 0.004), 0, 0.165)
    add('seam', band(0.126, 0.004), 0, -0.032)
    if (peppermint) {
      // Sloping bands around the glaze follow its slight taper.
      for (let i = 0; i < 9; i++) {
        const stripe = new CylinderGeometry(0.1318, 0.1285, 0.166, 7, 6, true, i * Math.PI * 2 / 9, 0.31)
        const pos = stripe.getAttribute('position')
        for (let j = 0; j < pos.count; j++) {
          const pt = v(0, 0, 0).fromBufferAttribute(pos, j)
          pt.applyAxisAngle(v(0, 1, 0), 4 * pt.y)
          pos.setXYZ(j, pt.x, pt.y, pt.z)
        }
        stripe.computeVertexNormals()
        add('seam', stripe, 0, 0.065)
      }
    } else {
      add('seam', new CylinderGeometry(0.131, 0.13, 0.036, 40, 1, true), 0, 0.06)
    }
    add('#542116', lathe([[0.115, 0.155], [0.111, 0.152], [0, 0.152]]))
    for (const side of [-1, 1]) {
      const marshmallow = lathe([[0, -0.022], [0.03, -0.022], [0.034, -0.017], [0.034, 0.018], [0.03, 0.024], [0, 0.024]], 18)
      add('paper', marshmallow.rotateX(0.19).rotateZ(side * 0.22), side * 0.044, 0.165, side * 0.02)
    }
    if (peppermint) {
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4
        add('seam', panel(0.013, 0.009, 0.01, 0.003, 1).rotateY(a), 0.083 * Math.cos(a), 0.155, 0.083 * Math.sin(a))
      }
    }
  },
  ice_lolly: (add) => {
    // The bite is part of the silhouette from either side.
    add('#dfb479', panel(0.037, 0.183, 0.016, 0.015), 0, 0.019)
    add('paint', panel(0.157, 0.171, 0.071, 0.027, 3), 0, 0.157)
    const lemon = new Shape()
    lemon.moveTo(-0.071, 0.215)
    lemon.lineTo(0.071, 0.215)
    lemon.lineTo(0.071, 0.272)
    lemon.quadraticCurveTo(0.039, 0.259, 0.036, 0.294)
    lemon.quadraticCurveTo(-0.003, 0.287, 0.003, 0.33)
    lemon.bezierCurveTo(-0.035, 0.33, -0.071, 0.311, -0.071, 0.276)
    lemon.closePath()
    add('paper', new ExtrudeGeometry(lemon, {
      depth: 0.058, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 3, curveSegments: 10,
    }), 0, 0, -0.029)
    for (const side of [-1, 1]) {
      add('seam', panel(0.011, 0.041, 0.007, 0.005), -0.051, 0.245, side * 0.036)
      add('seam', new SphereGeometry(0.006, 8, 6), -0.051, 0.195, side * 0.035)
    }
  },
  gift: (add) => {
    // A separate lid, with the crossed bands continuing over its edge.
    for (const [w, h, y] of [[0.264, 0.173, 0.054], [0.279, 0.064, 0.169]]) {
      add('paint', panel(w, h, w, 0.009), 0, y)
      add('trim', panel(w + 0.005, h + 0.004, 0.041, 0.005), 0, y)
      add('trim', panel(0.041, h + 0.006, w + 0.005, 0.005), 0, y)
    }
    for (const side of [-1, 1]) {
      const loop = new TorusGeometry(0.042, 0.008, 8, 24)
        .scale(1.28, 0.64, 2.3).rotateZ(side * 0.45).rotateY(side * 0.27)
      add('trim', loop, side * 0.051, 0.241)
      add('trim', panel(0.126, 0.01, 0.039, 0.004).rotateY(-side * 0.67), side * 0.059, 0.208, 0.046)
    }
    add('paint', new SphereGeometry(0.025, 16, 10), 0, 0.226)
    add('accent', new SphereGeometry(0.022, 16, 10), 0, 0.228, 0.011)
  },
  pie: (put) => {
    // Held up to show it off: the top faces forward and a little up whatever angle the claw grips
    // at, and it is big enough to read as a pie from across the room.
    const turn = new Quaternion().setFromUnitVectors(v(0, 1, 0), v(0, 0.45, 1).normalize())
    const add: Add = (tone, geo, x = 0, y = 0, z = 0) => put(tone, geo.translate(x, y, z).applyQuaternion(turn), 0, 0.12, 0)
    add('aluminium', lathe([[0, -0.022], [0.236, -0.022], [0.252, -0.017], [0.273, 0.043], [0.303, 0.054], [0.305, 0.061], [0.264, 0.061], [0, 0.002]], 48))
    add('paper', lathe([[0.259, 0.043], [0.274, 0.07], [0.241, 0.075], [0.136, 0.071], [0, 0.073]], 48))
    // Flute a continuous pastry rim and pipe a tapered spiral of cream.
    const crust = new TorusGeometry(0.278, 0.025, 10, 120)
    const pos = crust.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const fold = Math.cos(24 * Math.atan2(y, x))
      pos.setXYZ(i, x * (1 + 0.023 * fold), y * (1 + 0.023 * fold), pos.getZ(i) + 0.004 * fold)
    }
    crust.computeVertexNormals()
    add('paint', crust.rotateX(-Math.PI / 2), 0, 0.078)
    const swirl = Array.from({ length: 29 }, (_, i) => {
      const t = i / 28
      const r = 0.064 * (1 - t)
      return v(r * Math.cos(15 * t), 0.08 + 0.07 * t + 0.036 * t ** 8, r * Math.sin(15 * t))
    })
    add('seam', new SphereGeometry(0.054, 16, 12).scale(1, 0.65, 1), 0, 0.09)
    add('seam', taperedTube(swirl, 0.033, 0.009, 56))
  },
}

/** Width between the fingertips and depth in front of the palm, in claw units. */
const GRIPS: Record<Prop, [number, number]> = {
  phone: [0.21, 0.016], book: [0.27, 0.052], clipboard: [0.27, 0.023],
  mug: [0.21, 0.062], tea_cup: [0.22, 0.112], can: [0.23, 0.057],
  controller: [0.22, 0.067], lantern: [0.06, 0.06], watering_can: [0.24, 0.084],
  gift: [0.22, 0.094], pie: [0.18, 0.093], kinara: [0.18, 0.093],
  dreidel: [0.127, 0.07], ice_lolly: [0.05, 0.03], marshmallow_stick: [0.04, 0.022],
  staff: [0.056, 0.023], sceptre: [0.046, 0.024],
}

export function heldProp(kit: Kit, wear: Wearable, tag: 'L' | 'R'): void {
  const prop = kit.visual.prop
  const bone = `claw${tag}`
  const socket = kit.rig.sockets.get(bone)
  if (!prop || !socket) return
  const { clawSize: S, claw } = wear.arm
  const [width, depth] = GRIPS[prop]
  const long = prop === 'staff' || prop === 'marshmallow_stick'
  const sign = tag === 'L' ? 1 : -1
  const thumb = kit.rig.bone(`thumb${tag}`)
  const opening = Math.max(0, (width - 0.04) / (0.46 * claw.reach))
  const pinch = new Quaternion().setFromAxisAngle(v(0, 0, 1), -sign * opening)
  const model = new Group()
  model.name = `held:${prop}`
  socket.node.add(model)
  model.scale.setScalar(S)
  const add: Add = (tone, geo, x = 0, y = 0, z = 0) => {
    kit.add(bone, tone, geo.translate(x, y, z))
  }
  BUILDS[prop](add, kit)

  const centre = v(-sign * (0.02 + width * 0.48), -0.07 * claw.reach, 0).multiplyScalar(S)
  const across = v(0, 0, 0)
  const tip = v(0, 0, 0)
  const inverse = new Quaternion()
  const tilt = new Euler()
  const turn = new Quaternion()
  kit.grip = {
    bone, model,
    update(orientation) {
      // A waving claw rolls half a turn. Follow its travel and a little of
      // its tilt, keeping the item upright in the character's own space.
      thumb.quaternion.copy(pinch)
      across.set(1, 0, 0).applyQuaternion(orientation)
      tip.set(0, -1, 0).applyQuaternion(orientation)
      inverse.copy(orientation).invert()
      const drop = Math.max(0, -tip.y)
      const offset = depth + drop * (0.045 + 0.06 * (claw.bulk - 1)) + 0.1 * across.y ** 2
      model.position.set(0, 0, S * offset).applyQuaternion(inverse).add(centre)
      const lean = long ? -sign * (0.21 + 0.21 * Math.max(0, tip.y)) : 0
      tilt.set((long ? -0.03 : 0.12) + 0.23 * drop, -0.54 * across.z, 0.36 * across.y + lean, 'YXZ')
      model.quaternion.copy(inverse).multiply(turn.setFromEuler(tilt))
    },
  }
}
