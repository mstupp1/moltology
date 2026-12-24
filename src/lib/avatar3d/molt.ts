/**
 * The molt (prototype): the character heaves against its shell until it cracks, fights its way out
 * through the front trailing slime, lands wet beside it, shakes itself off and pays its respects.
 * The empty shell keeps the pose and the face it was shed in. `moltFrame` is the choreography as
 * plain numbers; `createMolt` builds the shell and plays the beats; the stage moves the character
 * and the camera. Debris and slime are in molt-fx.ts, sound in molt-sound.ts.
 */
import {
  Color,
  DoubleSide,
  FrontSide,
  Group,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Quaternion,
  SphereGeometry,
  ShaderMaterial,
  Mesh,
  Box3,
  Vector2,
  Vector3,
  type BufferAttribute,
  type Object3D,
  type Material,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import type { ShellPalette } from '../avatar/traits'
import { buildCharacter, type Character3D } from './character'
import type { Avatar3DLook } from './look'
import { createEndingRig, createFooting, endingFrame, ENDINGS, type EndingFrame, type HuskEnding } from './molt-endings'
import { createMoltFx } from './molt-fx'
import { playMoltSound, type MoltSound } from './molt-sound'
import type { Rig } from './rig'

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

/** When each beat starts, in seconds. */
export const MOLT_BEATS = {
  /** The effort shows. */
  strain: 0.5,
  /** It has given. Everything stops. */
  hush: 2.2,
  /** Through the front of the shell, and squeezing out. */
  rip: 2.7,
  /** Free, and into the air. */
  pop: 3.6,
  land: 4.2,
  /** The empty shell stands a moment, then does its thing (molt-endings.ts). */
  husk: 4.35,
  /** A slow, loose shake, like a wet dog in no hurry. */
  shake: 4.65,
  /** It notices what became of the shell, which has finished by now. */
  see: 6.55,
  nod: 7.6,
  /** A long look at the camera. */
  stare: 8.9,
  end: 10.4,
} as const
/** The two efforts, the second worse than the first. */
export const MOLT_HEAVES = [0.95, 1.75] as const
const SHAKE_SECONDS = 1.8
const SHAKE_SWINGS = 3

/** Which way the shake has thrown the body at `t` (-1..1): it winds up, swings, and runs down. */
export function shakeSwing(t: number): number {
  const s = clamp01((t - MOLT_BEATS.shake) / SHAKE_SECONDS)
  const turns = SHAKE_SWINGS * (s - (0.3 * Math.sin(s * Math.PI * 2)) / (Math.PI * 2))
  return Math.sin(turns * Math.PI * 2) * shakeForce(t)
}
const shakeForce = (t: number) => Math.max(0, Math.sin(clamp01((t - MOLT_BEATS.shake) / SHAKE_SECONDS) * Math.PI)) ** 0.7

/** When the shake turns back on itself, which is when the slime lets go. */
export const SHAKE_FLICKS: readonly { at: number; side: 1 | -1; force: number }[] = (() => {
  const flicks: { at: number; side: 1 | -1; force: number }[] = []
  const step = 1 / 120
  for (let t = MOLT_BEATS.shake + step; t < MOLT_BEATS.shake + SHAKE_SECONDS; t += step) {
    const [a, b, c] = [shakeSwing(t - step), shakeSwing(t), shakeSwing(t + step)]
    if (Math.abs(b) > 0.25 && Math.abs(b) >= Math.abs(a) && Math.abs(b) > Math.abs(c)) flicks.push({ at: t, side: b > 0 ? 1 : -1, force: Math.abs(b) })
  }
  return flicks
})()

export const moltSounds = (ending: HuskEnding): { at: number; sound: MoltSound; amount?: number }[] => [
  { at: MOLT_BEATS.strain, sound: 'creak', amount: 0.7 },
  { at: MOLT_HEAVES[0], sound: 'crack', amount: 0.7 },
  { at: 1.4, sound: 'creak' },
  { at: MOLT_HEAVES[1], sound: 'crack' },
  { at: MOLT_BEATS.hush + 0.22, sound: 'drip' },
  { at: MOLT_BEATS.rip, sound: 'crack' },
  { at: MOLT_BEATS.rip + 0.04, sound: 'squelch' },
  { at: MOLT_BEATS.rip + 0.48, sound: 'squelch', amount: 0.85 },
  { at: MOLT_BEATS.pop, sound: 'pop' },
  { at: MOLT_BEATS.pop + 0.13, sound: 'snap' },
  { at: MOLT_BEATS.pop + 0.21, sound: 'snap', amount: 0.8 },
  { at: MOLT_BEATS.pop + 0.31, sound: 'snap', amount: 0.9 },
  { at: MOLT_BEATS.land, sound: 'splat' },
  ...SHAKE_FLICKS.map(({ at, force }) => ({ at: at - 0.12, sound: 'shake' as const, amount: force })),
  { at: MOLT_BEATS.see + 0.2, sound: 'drip' },
  { at: MOLT_BEATS.nod - 0.2, sound: 'drip', amount: 0.7 },
  ...ENDINGS[ending].sounds.map((s) => ({ ...s, at: MOLT_BEATS.husk + s.at })),
]

/** How far to the side the character lands, and how wide a view takes in both. */
export const MOLT_STEP_ASIDE = 1.78
export const MOLT_SPAN = 4.25
/** The later stages are broader, and land further off so a claw does not end up in the empty shell. */
export function stepAside({ race, stage }: Pick<Avatar3DLook, 'race' | 'stage'>): number {
  if (stage === 4) return race === 'crab' ? 2.6 : 2.2
  return stage === 3 && race === 'crab' ? 2 : MOLT_STEP_ASIDE
}

const smooth = (x: number) => {
  const c = clamp01(x)
  return c * c * (3 - 2 * c)
}
const between = (t: number, from: number, to: number) => (t - from) / (to - from)

/** One effort: drawn in tight, then thrown outward against the shell, ringing as it holds. */
function heave(x: number): number {
  if (x < -0.26) return 0
  if (x < 0) return -0.55 * smooth((x + 0.26) / 0.26)
  if (x < 0.05) return -0.55 + 1.55 * (x / 0.05)
  return Math.exp(-(x - 0.05) * 5.5) * Math.cos((x - 0.05) * 19)
}

export interface MoltFrame {
  /** Where the character stands or flies, before stature. */
  x: number
  y: number
  z: number
  yaw: number
  /** Leaning out of the shell and wriggling (radians). */
  lean: number
  roll: number
  /** Bulging sideways and squashed down against the shell (0 none, negative drawn in). */
  bulge: number
  /** Squeezed small inside the shell while it is stuck (a share of its size). */
  squeeze: number
  /** How far the cracks have run (0..1). */
  crack: number
  /** How far the camera has pulled back to take in both (0..1), and its push in on the strain. */
  wide: number
  push: number
  /** Whether the shell stands on its own yet. */
  shed: boolean
  /** Shaking dry: how far the arms are flung out (0..1). */
  fling: number
  /** The shell dragged forward and rocking (radians), and sinking once empty. */
  pitch: number
  rock: number
  sink: number
  /** What the shell does at the end, and how far the camera has eased over to watch it (0..1). */
  ending: EndingFrame
  watch: number
}

const AXIS_X = new Vector3(1, 0, 0)
const AXIS_Z = new Vector3(0, 0, 1)

/** The whole performance at `t` seconds. */
export function moltFrame(t: number, ending: HuskEnding = 'claw', aside = MOLT_STEP_ASIDE): MoltFrame {
  const b = MOLT_BEATS
  const effort = t < b.hush ? smooth(between(t, b.strain, b.hush - 0.4)) * (1 - smooth(between(t, b.hush - 0.12, b.hush))) : 0
  const pulse = MOLT_HEAVES.reduce((sum, at, i) => sum + heave(t - at) * (0.8 + i * 0.5), 0)
  // Out through the front in one long squeeze, slowest where it is widest.
  const u = clamp01(between(t, b.rip, b.pop))
  const out = 0.42 * smooth(u * 5) + 0.12 * u + 0.46 * u ** 4
  const flight = clamp01(between(t, b.pop, b.land))
  const held = out * (1 - smooth(flight * 1.6))
  const wriggle = u > 0 && u < 1 ? Math.sin(u * Math.PI * 4) * Math.min(1, u * 6) * Math.min(1, (1 - u) * 6) : 0
  const swing = shakeSwing(t)
  const facing = smooth(between(t, b.see, b.see + 0.55)) * (1 - smooth(between(t, b.stare, b.stare + 0.8)))
  const since = t - b.pop
  const ring = since > 0 ? Math.exp(-since * 2.4) : 0
  const landed = t - b.land
  return {
    x: aside * (flight * 0.65 + smooth(flight) * 0.35) + Math.sin(t * 71) * 0.018 * effort * effort + 0.05 * wriggle,
    y: 4 * 0.46 * flight * (1 - flight) + 0.13 * held,
    z: 0.34 * held + 0.3 * Math.sin(flight * Math.PI) + 0.1 * flight,
    yaw: -0.85 * facing + 0.36 * swing,
    lean: 0.26 * held,
    roll: 0.13 * wriggle + 0.1 * shakeSwing(t - 0.06),
    bulge: 0.035 * effort + 0.085 * pulse + 0.007 * Math.sin(t * 47) * effort + (landed > 0 ? 0.13 * Math.exp(-landed * 7) * Math.cos(landed * 20) * Math.min(1, landed * 25) : 0),
    squeeze: t < b.rip ? 0 : 0.085 * smooth(between(t, b.rip, b.rip + 0.12)) * (1 - smooth(flight * 1.5)),
    crack: MOLT_HEAVES.reduce((sum, at, i) => sum + smooth((t - at) / 0.12) * [0.55, 0.45][i], 0),
    wide: smooth(between(t, b.rip + 0.45, b.pop + 0.05)),
    push: smooth(between(t, b.strain, b.hush - 0.4)) * (1 - 0.75 * smooth(between(t, b.hush, b.rip)) - 0.25 * smooth(between(t, b.rip + 0.45, b.pop))),
    shed: t >= b.rip,
    pitch: since <= 0 ? 0.13 * out : 0.15 * ring * Math.cos(since * 12) + 0.03 * (1 - ring),
    rock: since <= 0 ? 0.05 * wriggle : 0.09 * ring * Math.sin(since * 13),
    sink: 0.045 * smooth(since / 1.2),
    fling: shakeForce(t),
    ending: endingFrame(ending, t - b.husk),
    watch: smooth(between(t, b.see, b.see + 0.6)),
  }
}

const mixHex = (from: string, to: string, k: number) => `#${new Color(from).lerp(new Color(to), k).getHexString()}`

/** The member's own colours, washed toward one tone. */
function wash(p: ShellPalette, to: string, k: number): ShellPalette {
  return {
    ...p,
    highlight: mixHex(p.highlight, '#ffffff', k),
    base: mixHex(p.base, to, k),
    shade: mixHex(p.shade, to, k * 0.8),
    deep: mixHex(p.deep, to, k * 0.4),
    belly: mixHex(p.belly, to, k * 0.7),
    bellyShade: mixHex(p.bellyShade, to, k * 0.7),
    marking: mixHex(p.marking, to, k * 0.8),
  }
}

/** Fresh out of the shell: a shade paler, and shiny. It hardens back when the shell is put away. */
export const tenderLook = (look: Avatar3DLook): Avatar3DLook => ({
  ...look,
  palette: wash(look.palette, '#ffe9e2', 0.26),
  finish: look.finish === 'satin' || look.finish === 'matte' || look.finish === 'velvet' ? 'glossy' : look.finish,
})

/** The shell left behind: no gear, faded, holding the flex. */
export const huskLook = (look: Avatar3DLook): Avatar3DLook => ({
  ...look,
  palette: wash(look.palette, '#f0c98c', 0.5),
  finish: 'glossy',
  bellyColor: undefined,
  markingColor: undefined,
  tipColor: undefined,
  blush: undefined,
  equipment: undefined,
  accessory: 'none',
  pose: 'flex',
})

/** Shared by the shell and its depth pass: the broken opening in the chest, negative inside it. */
const HOLE_GLSL = /* glsl */ `
  uniform vec3 uBreak; uniform float uFace; uniform vec2 uHole;
  float moltCorner(float i) { return fract(sin(mod(i, 13.0) * 91.7 + 4.1) * 43758.5453); }
  float moltHole(vec3 p) {
    // Straight breaks between uneven corners, and never up into the face.
    vec2 d = (p.xy - uBreak.xy) / uHole;
    float n = (atan(d.y, d.x) / 6.28318 + 0.5) * 13.0;
    float edge = 0.8 + 0.3 * mix(moltCorner(floor(n)), moltCorner(floor(n) + 1.0), fract(n));
    return max((length(d) - edge) * min(uHole.x, uHole.y), p.y - uFace);
  }`
/** The front wall of the body goes and its back stays; limbs lose whatever would poke into the hollow. */
const openGlsl = (kind: 'torso' | 'husk') => /* glsl */ `
  float moltRim = moltHole(vRest);
  if (moltRim < 0.0${kind === 'torso' ? ' && vRest.z > 0.0' : ''}) discard;`

/** Where the cracks run: along some of the borders of an uneven, bent 3D cell pattern. */
const CRACKS_GLSL = /* glsl */ `
  uniform float uCrack; uniform vec3 uGap; uniform vec3 uFlesh;
  vec3 moltSlope = vec3(0.0);
  float moltIn = 0.0;
  vec3 moltHash(vec3 p) {
    p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
    return fract(sin(p) * 43758.5453);
  }
  float moltFar(vec3 p) { return length((p - uBreak) * vec3(1.0, 0.85, 0.7)); }
  // Distance to the nearest crack (rest units) and, in dir, which way it lies.
  float moltCrack(vec3 at, out vec3 dir) {
    vec3 p = at * 4.1 + 0.55 * (vec3(a3Noise(at * 5.0), a3Noise(at * 5.0 + 17.0), a3Noise(at * 5.0 + 41.0)) - 0.5);
    p += 0.12 * (vec3(a3Noise(at * 19.0), a3Noise(at * 19.0 + 9.0), a3Noise(at * 19.0 + 23.0)) - 0.5);
    vec3 cell = floor(p), f = fract(p), home = vec3(0.0), toHome = vec3(0.0);
    float near = 9.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 g = vec3(float(x), float(y), float(z));
      vec3 o = g + moltHash(cell + g) - f;
      float d = dot(o, o);
      if (d < near) { near = d; home = g; toHome = o; }
    }
    float best = 9.0;
    dir = vec3(0.0);
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 g = home + vec3(float(x), float(y), float(z));
      vec3 o = g + moltHash(cell + g) - f;
      vec3 across = o - toHome;
      if (dot(across, across) < 1e-4) continue;
      // Both sides of a border agree on whether it broke. Leaving some whole keeps it from looking tiled.
      if (moltHash(cell * 2.0 + home + g).x > 0.6) continue;
      float d = dot(0.5 * (toHome + o), normalize(across));
      if (d < best) { best = d; dir = normalize(across); }
    }
    return best / 4.1;
  }`

interface Break {
  uBreak: { value: Vector3 }
  uFace: { value: number }
  uHole: { value: Vector2 }
  uCrack: { value: number }
  uGap: { value: Color }
  uFlesh: { value: Color }
}

function breakOf(rig: Rig, look: Avatar3DLook): Break {
  const mouth = rig.restWorldOf('mouthOpen').position
  // The belly plate is what gives: the opening takes most of it, from the top down.
  const plate = new Box3().setFromBufferAttribute(rig.mesh('pelvis', 'belly')!.geometry.getAttribute('restPos') as BufferAttribute)
  const width = plate.max.x * 0.9
  const height = Math.min(((plate.max.y - plate.min.y) / 2) * 0.95, width * 1.15)
  return {
    uBreak: { value: new Vector3(0, plate.max.y - height - 0.01, plate.max.z) },
    uFace: { value: mouth.y - 0.06 },
    uHole: { value: new Vector2(width, height) },
    uCrack: { value: 0 },
    uGap: { value: new Color(look.palette.deep) },
    uFlesh: { value: new Color(mixHex(look.palette.base, '#ffe3da', 0.62)) },
  }
}

/** The living shell, the empty one's limbs, and the empty one's body with its opening. */
type ShellKind = 'member' | 'husk' | 'torso'

/** Colour: a dark gap with a hint of what is beneath, drawn no finer than the screen can show. */
const crackColour = (kind: ShellKind) => /* glsl */ `
  float moltPixel = max(length(a3RdX), length(a3RdY));
  float moltReach = moltFar(vRest);
  float moltRun = uCrack * 0.86 - moltReach - 0.14 * a3Noise(vRest * 7.0);
  if (moltRun > 0.0) {
    vec3 moltDir;
    float moltE = moltCrack(vRest, moltDir);
    // Measured along the shell. Where the break runs flat beneath the surface there is no line to
    // draw, only a blotch, so it fades out.
    vec3 moltN = normalize(cross(a3RdX, a3RdY) + 1e-9);
    float moltAcross = length(moltDir - moltN * dot(moltDir, moltN));
    moltE /= max(moltAcross, 0.2);
    // Widest by the break, tapering to a hairline as it runs out, never even along its length.
    float moltW = 0.0165 * smoothstep(0.0, 0.62, moltRun) * (0.3 + 1.2 * a3Noise(vRest * 8.0 + 31.0)) * (1.0 - a3Soft) * smoothstep(0.3, 0.65, moltAcross);
    moltW *= mix(1.0, 0.6, smoothstep(uFace - 0.05, uFace + 0.12, vRest.y));
    moltIn = (1.0 - smoothstep(moltW - moltPixel, moltW + moltPixel, moltE)) * smoothstep(0.15, 1.0, moltW / moltPixel);
    float moltDeep = clamp(1.0 - moltE / max(moltW, 1e-4), 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(uGap, uFlesh, 0.4 * smoothstep(0.35, 1.0, moltDeep)), moltIn);
    // The broken edges round over into the gap, so they catch the light.
    float moltLip = moltW * 0.9 + 0.004;
    moltSlope = -moltDir * 0.85 * (1.0 - moltIn) * (1.0 - smoothstep(moltW, moltW + moltLip, moltE)) * smoothstep(0.3, 1.5, moltW / moltPixel);
  }
  ${kind === 'torso' ? /* glsl */ `
  // The thickness of the shell, showing pale round the opening.
  if (vRest.z > 0.0) {
    float moltCut = 1.0 - smoothstep(0.012, 0.02 + moltPixel, moltRim);
    diffuseColor.rgb = mix(diffuseColor.rgb, uFlesh, 0.8 * moltCut);
    vec2 moltOut = normalize(vRest.xy - uBreak.xy + 1e-5);
    moltSlope = mix(moltSlope, vec3(moltOut, 0.0) * 0.8, moltCut);
  }
  if (!gl_FrontFacing) {
    diffuseColor.rgb = uGap * (0.35 + 0.5 * smoothstep(0.0, -0.4, vRest.z));
    moltSlope = vec3(0.0);
  }` : ''}`
/** Relief: carried onto the screen the way the shell's own bumps are (materials.ts). */
const crackRelief = (kind: ShellKind) => /* glsl */ `
  {
    vec2 moltD = vec2(dot(moltSlope, a3RdX), dot(moltSlope, a3RdY));
    vec3 moltR1 = cross(a3Sy, normal);
    vec3 moltR2 = cross(normal, a3Sx);
    float moltDet = dot(a3Sx, moltR1);
    normal = normalize(abs(moltDet) * normal - sign(moltDet) * (moltD.x * moltR1 + moltD.y * moltR2));
  }
  ${kind !== 'member' ? /* glsl */ `
  // Old shell is horn: clear where you look straight through it, amber and solid toward its edges.
  float moltEdge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
  diffuseColor.a = gl_FrontFacing ? mix(0.66, 0.98, smoothstep(0.1, 0.85, moltEdge)) : 1.0;
  // The soles, shown when it sits or falls, are several flat pads on one plane: solid, or they flicker.
  // Being solid, they would outshine the rest of the shell, which lets the dark through.
  if (vRest.y < 0.012) { diffuseColor.a = 1.0; diffuseColor.rgb *= 0.42; }
  diffuseColor.a = max(diffuseColor.a, moltIn * 0.92);` : ''}`

/** Teach a character's shell to crack. Returns a way to put its materials back. */
function crackShell(rig: Pick<Rig, 'meshes'>, uniforms: Break, kindOf: (mesh: Mesh) => ShellKind): { materials: MeshPhysicalMaterial[]; restore: () => void } {
  const undo: (() => void)[] = []
  const materials = new Set<MeshPhysicalMaterial>()
  for (const mesh of rig.meshes) {
    const slot = mesh.name.split(':')[1]
    const material = mesh.material as MeshPhysicalMaterial
    if (!['shell', 'belly', 'fin'].includes(slot) || !material.userData.uniforms || materials.has(material)) continue
    materials.add(material)
    const kind = kindOf(mesh)
    const { onBeforeCompile, customProgramCacheKey } = material
    material.onBeforeCompile = (shader, renderer) => {
      onBeforeCompile.call(material, shader, renderer)
      Object.assign(shader.uniforms, uniforms)
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${HOLE_GLSL}\n${CRACKS_GLSL}\nvoid main() {`)
        .replace('diffuseColor.rgb = mix(uShade * 0.62, a3Tint, a3Ao);', `diffuseColor.rgb = mix(uShade * 0.62, a3Tint, a3Ao);\n${crackColour(kind)}`)
        .replace('float a3Under =', `${crackRelief(kind)}\nfloat a3Under =`)
      if (kind !== 'member') shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${openGlsl(kind)}`)
    }
    material.customProgramCacheKey = () => `avatar3d-molt-${kind}-6`
    material.needsUpdate = true
    undo.push(() => {
      Object.assign(material, { onBeforeCompile, customProgramCacheKey })
      material.needsUpdate = true
    })
  }
  return { materials: [...materials], restore: () => undo.forEach((f) => f()) }
}

/** A second material that draws exactly like this one and shares its settings. */
function twinOf(material: MeshPhysicalMaterial): MeshPhysicalMaterial {
  // Cloning copies userData as text, which would write out whole textures: carry it across by hand.
  const { userData } = material
  material.userData = {}
  const twin = material.clone()
  material.userData = userData
  twin.userData = { ...userData }
  twin.onBeforeCompile = material.onBeforeCompile
  twin.customProgramCacheKey = material.customProgramCacheKey
  return twin
}

/** The dark hollow behind the opening: hides the stumps of the limbs and gives it depth. */
function hollow(rig: Rig, uniforms: Break) {
  const { x, y, z } = uniforms.uBreak.value
  const size = uniforms.uHole.value
  const geometry = new SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2)
  geometry.rotateX(-Math.PI / 2)
  geometry.scale(size.x * 1.2, size.y * 1.2, Math.min(0.17, z))
  geometry.translate(x, y, z * 0.55)
  const material = new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    uniforms: { uGap: uniforms.uGap },
    vertexShader: 'varying vec3 vAt; varying float vDeep; void main() { vAt = normal; vDeep = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // Lit a little from above, near the front, and lost to the dark further in.
    fragmentShader: `uniform vec3 uGap; varying vec3 vAt; varying float vDeep;
      void main() {
        gl_FragColor = vec4(uGap * mix(1.25, 0.1, smoothstep(0.12, 0.72, vDeep)) * (1.0 - 0.5 * normalize(vAt).y), 1.0);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new Mesh(rig.localize('pelvis', geometry), material)
  mesh.renderOrder = 2
  rig.bone('pelvis').add(mesh)
  return () => {
    geometry.dispose()
    material.dispose()
  }
}

/**
 * Hidden doubles of a character's meshes in the materials the molt will switch it to, so the
 * browser can compile those in the background while the character itself stays on screen.
 */
function understudy(rig: Rig, uniforms: Break) {
  const group = new Group()
  group.visible = false
  const twins = new Map<Material, MeshPhysicalMaterial[]>()
  const meshes: Mesh[] = []
  for (const mesh of rig.meshes) {
    const material = mesh.material as MeshPhysicalMaterial
    if (!material.userData.uniforms || !['shell', 'belly', 'fin'].includes(mesh.name.split(':')[1])) continue
    if (!twins.has(material)) {
      const wet = twinOf(material)
      wet.clearcoat = 1
      twins.set(material, [twinOf(material), wet])
    }
    for (const twin of twins.get(material)!) {
      const double = mesh.clone(false)
      double.material = twin
      meshes.push(double)
      group.add(double)
    }
  }
  crackShell({ meshes }, uniforms, () => 'member')
  return {
    group,
    dispose() {
      group.removeFromParent()
      for (const pair of twins.values()) for (const m of pair) m.dispose()
    },
  }
}

/** An empty shell: thin enough to see through, broken open at the chest, with nobody in the eyes. */
function buildHusk(look: Avatar3DLook) {
  const character = buildCharacter(huskLook(look))
  const { rig } = character
  character.setPose('flex', true)
  character.setFace('angry', true)
  character.update(0, 0, false)

  const uniforms = breakOf(rig, huskLook(look))
  uniforms.uCrack.value = 1
  uniforms.uFlesh.value.set(mixHex(look.palette.base, '#fff0d2', 0.72))
  // The body opens; the limbs, drawn in the same materials, must not. Give the body its own.
  const torso = new Map<Material, MeshPhysicalMaterial>()
  const body = rig.meshes.filter((m) => /^(chest|pelvis):(shell|belly)$/.test(m.name))
  for (const mesh of body) {
    const material = mesh.material as MeshPhysicalMaterial
    if (!torso.has(material)) torso.set(material, twinOf(material))
    mesh.material = torso.get(material)!
  }
  crackShell(rig, uniforms, (mesh) => (body.includes(mesh) ? 'torso' : 'husk'))
  const closeHollow = hollow(rig, uniforms)
  for (const m of rig.meshes) {
    const material = m.material as Material
    if (!material.userData.uniforms || material.transparent) continue
    // Light glows through it toward the edges, as it does through feelers and fins.
    if (material.userData.uniforms.uThin) material.userData.uniforms.uThin.value = 0.8
    Object.assign(material, { transparent: true, side: DoubleSide, shadowSide: FrontSide })
  }
  // Depth first, so the far side of the shell never shows through the near side in patches.
  const depthMaterial = (kind: 'torso' | 'husk' | null) => {
    const depth = new MeshBasicMaterial({ colorWrite: false, transparent: true, side: DoubleSide })
    if (!kind) return depth
    depth.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 restPos;\nvarying vec3 vRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = restPos;')
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `varying vec3 vRest;\n${HOLE_GLSL}\nvoid main() {`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${openGlsl(kind)}`)
    }
    depth.customProgramCacheKey = () => `avatar3d-molt-depth-${kind}-5`
    return depth
  }
  const depth = { torso: depthMaterial('torso'), husk: depthMaterial('husk'), plain: depthMaterial(null) }
  const glass = new MeshPhysicalMaterial({ color: '#fff3dc', roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.42, envMapIntensity: 1.8 })
  for (const mesh of [...rig.meshes]) {
    const slot = mesh.name.split(':')[1]
    if (slot === 'eye' || slot === 'eyeR') mesh.material = glass
    // Nobody left to have teeth.
    if (slot === 'teeth' || slot === 'tongue') {
      mesh.visible = false
      continue
    }
    const behind = mesh.clone(false)
    behind.material = body.includes(mesh) ? depth.torso : ['shell', 'belly', 'fin'].includes(slot) ? depth.husk : depth.plain
    behind.castShadow = behind.receiveShadow = false
    behind.renderOrder = 1
    mesh.renderOrder = 2
    mesh.parent!.add(behind)
  }

  const limbs = createEndingRig(character)
  let settled = false
  return {
    character,
    pose: limbs.pose,
    /**
     * Its limbs move without it, so live contact shadows would stay behind where they were, and the
     * creases baked at the flexed joints would show as dark patches once those open.
     */
    settleShadows() {
      if (settled) return
      settled = true
      for (const m of rig.meshes) {
        const live = (m.material as Material).userData.uniforms?.uOccN
        if (live) live.value = 0
        const baked = m.geometry.getAttribute('bake')
        if (!baked) continue
        for (let i = 0; i < baked.count; i++) baked.setX(i, 0.7 + 0.3 * baked.getX(i))
        baked.needsUpdate = true
      }
    },
    dispose() {
      closeHollow()
      for (const m of torso.values()) m.dispose()
      for (const m of Object.values(depth)) m.dispose()
      glass.dispose()
    },
  }
}

/** Dripping wet, whatever its finish. */
function drench(m: MeshPhysicalMaterial) {
  Object.assign(m, { roughness: Math.min(m.roughness, 0.2), clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: Math.max(m.envMapIntensity, 1.7) })
}

export interface Molt {
  husk: Character3D
  /** Who climbs out, when the molt changes the character. */
  grown?: Character3D
  /** Chips, slime and puddles. */
  mess: Group
  /** How far to the side the character lands. */
  aside: number
  /** Hidden, to be compiled with the rest of the scene before `begin`. */
  warmUp: Group
  /** Take the stance, while anything still compiling finishes. */
  brace: () => void
  /** Everything is compiled: the performance may start, and the shell will end it this way. */
  begin: (ending: HuskEnding, silent?: boolean) => void
  /** Back to before `brace`, keeping everything built, so it can be performed again at once. */
  rewind: () => void
  /** Move on by `dt` and play any beat reached. The stage applies the frame and the camera jolt. */
  update: (dt: number, reducedMotion: boolean) => { frame: MoltFrame; split: boolean; jolt: number; done: boolean }
  /** Call after the character has moved: its arms and antennae trail behind the shake, and its feet stay out of the ground. */
  follow: () => void
  /** Give the character back its own colours, face and pose, and free what the molt made. */
  dispose: () => void
}

/**
 * Everything a molt needs, built without touching the character, so it can be done ahead of time.
 * `grown` is who climbs out, when the molt changes the character: it stands in for the member from
 * the moment the shell splits, and belongs to the molt from here on.
 */
export function createMolt(member: Character3D, grown?: Character3D): Molt {
  const { look } = member
  /** Whoever is out of the shell, or still in it: the same character unless it has grown. */
  const free = grown ?? member
  const aside = stepAside(free.look)
  const { rig, root } = free
  const husk = buildHusk(look)
  const shed = huskLook(look).palette
  const fx = createMoltFx({ shell: [shed.base, shed.shade, look.palette.base], goo: mixHex(free.look.palette.base, '#ffeee4', 0.5) })
  const uniforms = breakOf(member.rig, look)
  const warm = understudy(member.rig, uniforms)
  if (grown) {
    // Its new look is the point, so it keeps its colours and is only wet.
    grown.root.visible = false
    for (const mesh of grown.rig.meshes) if (['shell', 'belly', 'fin'].includes(mesh.name.split(':')[1])) drench(mesh.material as MeshPhysicalMaterial)
  }
  let cracks: ReturnType<typeof crackShell> | null = null
  let braced = false
  let ending: HuskEnding = 'claw'
  const scale = root.scale.x
  const memberScale = member.root.scale.x
  const huskScale = husk.character.root.scale.x
  const b = MOLT_BEATS
  const chest = uniforms.uBreak.value.clone().multiplyScalar(memberScale)
  let t = 0
  let jolt = 0
  let dripAt = 0
  const footingOf = (who: Character3D) => {
    const soles: Object3D[] = []
    for (const foot of ['footL', 'footR']) who.rig.bone(foot).traverse((o) => soles.push(o))
    return createFooting(soles)
  }
  const underfoot = { member: footingOf(member), free: grown && footingOf(grown) }
  /** The one on show now. */
  const shown = () => (t < b.rip ? member : free)
  const spot = new Vector3()
  const turn = new Quaternion()
  /** Where something on the character is now. */
  const on = (bone: string) => rig.bone(bone).getWorldPosition(spot)

  const strap = () => {
    // Slime from the rim of the hole to the same place on the body that just left it.
    const mine = rig.bone('chest')
    const theirs = husk.character.rig.bone('chest')
    root.updateMatrixWorld(true)
    husk.character.root.updateMatrixWorld(true)
    // And from the sleeves: the same point on both claws and arms, one of them still in the shell.
    for (const [i, name] of ['clawL', 'clawR', 'forearmL', 'forearmR', 'armL', 'armR', 'clawL', 'clawR', 'forearmL', 'forearmR'].entries()) {
      const at = new Vector3(i < 6 ? 0.03 : -0.05, i < 6 ? -0.05 : -0.14, 0.04)
      fx.string({ bone: husk.character.rig.bone(name), at }, { bone: rig.bone(name), at }, 0.5 + ((i * 3) % 7) * 0.12)
    }
    for (let i = 0; i < 9; i++) {
      const angle = (i / 9) * Math.PI * 2 + 0.3
      const rim = new Vector3(Math.cos(angle) * uniforms.uHole.value.x * 0.94, Math.sin(angle) * uniforms.uHole.value.y * 0.94, -0.03).add(uniforms.uBreak.value)
      const body = rim.clone().sub(uniforms.uBreak.value).multiplyScalar(0.75).add(uniforms.uBreak.value)
      // Both points are in the resting character's space; the shell's chest has not moved from there.
      fx.string(
        { bone: theirs, at: theirs.worldToLocal(rim.multiplyScalar(huskScale)) },
        { bone: mine, at: theirs.worldToLocal(body.multiplyScalar(huskScale)) },
        0.45 + ((i * 7) % 13) * 0.085,
      )
    }
  }

  const cuesFor = (last: (typeof ENDINGS)[HuskEnding], silent: boolean): { at: number; still?: boolean; play: () => void }[] => [
    { at: b.strain, play: () => member.setFace('angry') },
    ...MOLT_HEAVES.flatMap((at, i) => [
      { at: at - 0.2, play: () => member.setTalk(0.5, 'A') },
      {
        at,
        play: () => {
          member.setTalk(0.65 + i * 0.3, 'B')
          jolt = 0.5 + i * 0.6
          fx.throwChips(4 + i * 6, chest, 0.55 + i * 0.2)
          if (i) fx.spray(6 * i, chest, 0.7, 0.014, new Vector3(0, 0, 1))
        },
      },
      { at: at + 0.32, play: () => member.setTalk(0) },
    ]),
    { at: b.hush, play: () => { member.setTalk(0); member.setFace('shocked') } },
    {
      at: b.rip,
      play: () => {
        // New skin from here on: the cracks stay behind with the shell.
        free.setFace('angry')
        free.setTalk(1, 'D')
        strap()
        jolt = 1.3
        fx.throwChips(12, chest, 0.95)
        fx.spray(16, chest, 1.3, 0.024, new Vector3(0, 0.2, 0.8))
      },
    },
    { at: b.rip + 0.48, play: () => { free.setPose('cheer'); free.setTalk(0.7, 'B'); fx.spray(8, chest, 0.9, 0.018, new Vector3(0, 0, 0.8)) } },
    {
      at: b.pop,
      play: () => {
        free.setTalk(0)
        free.setFace('delighted')
        free.leap()
        jolt = 1.6
        fx.throwChips(16, chest, 1.15)
        fx.spray(22, chest, 1.6, 0.026, new Vector3(0.4, 0.4, 0.4))
      },
    },
    { at: b.rip, still: true, play: () => {
      uniforms.uCrack.value = 0
      if (!grown) {
        member.repaint(tenderLook(look))
        cracks?.materials.forEach(drench)
      }
      fx.spill(0, 0.12, 0.62)
    } },
    { at: b.pop, still: true, play: () => free.setPose('rest') },
    {
      at: b.land,
      play: () => {
        free.land()
        jolt = 0.8
        for (const foot of ['footL', 'footR']) fx.spray(9, on(foot), 1, 0.02)
      },
    },
    { at: b.land, still: true, play: () => fx.spill(aside, 0.14, 0.6) },
    { at: b.shake - 0.08, play: () => free.setFace('cheerful_squint') },
    // Slime leaves from whichever side is being thrown forward, a little less each time.
    ...SHAKE_FLICKS.map(({ at, side, force }, i) => ({
      at,
      play: () => {
        const out = new Vector3(-side * 0.8, 0.35, 0.5)
        fx.spray(Math.round(7 * force), on(side > 0 ? 'clawR' : 'clawL'), 1.1 * force, 0.02, out)
        if (i < 4) fx.spray(Math.round(4 * force), on('chest'), 1.2 * force, 0.014, out)
      },
    })),
    { at: b.shake + SHAKE_SECONDS, play: () => free.setFace('own') },
    { at: b.see + 0.3, play: () => free.setFace('shocked') },
    { at: b.nod - 0.15, play: () => free.setFace('sad') },
    { at: b.nod, play: () => free.gesture('nod', 1, 3.2) },
    { at: b.husk + last.impact, play: () => {
      jolt = last.jolt
      if (last.chips) fx.throwChips(last.chips, spot.set(0, 0.2, ending === 'timber' ? -0.7 : 0), 0.7)
    } },
    { at: b.stare, still: true, play: () => free.setFace('deadpan') },
    { at: b.end, still: true, play: () => free.setFace('own') },
    ...(silent ? [] : moltSounds(ending)).map(({ at, sound, amount }) => ({ at, play: () => playMoltSound(sound, amount) })),
  ]
  let cues: ReturnType<typeof cuesFor> = []
  let next = 0
  /** Each part swings later than the one it hangs from. */
  const trail = () => {
    const now = shakeSwing(t)
    const force = shakeForce(t)
    const swing = (name: string, axis: Vector3, angle: number) => rig.bones.get(name)?.quaternion.multiply(turn.setFromAxisAngle(axis, angle))
    for (const [tag, side] of [['L', 1], ['R', -1]] as const) {
      const arm = shakeSwing(t - 0.09) - now
      const claw = shakeSwing(t - 0.17) - now
      swing(`arm${tag}`, AXIS_Z, side * 0.3 * force + 0.22 * arm)
      swing(`arm${tag}`, AXIS_X, 0.3 * side * arm)
      swing(`claw${tag}`, AXIS_Z, 0.34 * claw)
      rig.chains.get(`antenna${tag}`)?.bones.forEach((name, i) => swing(name, AXIS_Z, 0.2 * (shakeSwing(t - 0.1 - i * 0.05) - now)))
    }
  }
  /** Give the character back its own colours, face and pose. */
  const release = () => {
    if (braced) {
      root.scale.setScalar(scale)
      member.root.scale.setScalar(memberScale)
      for (const who of [member, free]) who.root.rotation.x = who.root.rotation.z = 0
    }
    if (grown) grown.root.visible = false
    member.root.visible = true
    cracks?.restore()
    cracks = null
    if (!braced) return
    member.repaint(look)
    for (const who of grown ? [member, grown] : [member]) {
      who.setTalk(0)
      who.setFace('own')
      who.setPose(look.pose)
    }
    braced = false
  }
  return {
    husk: husk.character,
    grown,
    mess: fx.group,
    aside,
    warmUp: warm.group,
    brace() {
      braced = true
      member.setPose('flex')
      member.setFace('focused')
      grown?.setPose('flex', true)
    },
    begin(how, silent = false) {
      ending = how
      cues = cuesFor(ENDINGS[how], silent).sort((x, y) => x.at - y.at)
      husk.settleShadows()
      cracks ??= crackShell(member.rig, uniforms, () => 'member')
    },
    update(dt, reducedMotion) {
      const before = t
      // With motion reduced there is no performance, only its result.
      t = reducedMotion ? b.end : t + dt
      jolt = 0
      const frame = moltFrame(t, ending, aside)
      if (t < b.rip) uniforms.uCrack.value = frame.crack
      while (next < cues.length && cues[next].at <= t) {
        const cue = cues[next++]
        if (!reducedMotion || cue.still) cue.play()
      }
      const out = shown()
      if (grown) {
        member.root.visible = out === member
        grown.root.visible = out === grown
      }
      // Something bigger comes out at the size of the shell, and swells to its own as it gets free.
      const size = (out === member ? memberScale : scale + (Math.min(scale, memberScale * 1.02) - scale) * (1 - smooth(between(t, b.pop - 0.2, b.land)))) * (1 - frame.squeeze)
      out.root.scale.set(size * (1 + frame.bulge), size * (1 - frame.bulge * 0.6), size * (1 + frame.bulge))
      out.root.rotation.x = frame.lean
      out.root.rotation.z = frame.roll
      const shell = husk.character.root
      shell.visible = frame.shed
      shell.scale.set(huskScale, huskScale * (1 - frame.sink), huskScale)
      const tipped = { ...frame.ending, pitch: frame.pitch + frame.ending.pitch, rock: frame.rock + frame.ending.rock }
      shell.rotation.x = tipped.pitch
      shell.rotation.z = tipped.rock
      shell.rotation.y = tipped.yaw
      // The stage adds this to where the shell stands.
      shell.userData.jumpY = frame.shed ? husk.pose(tipped) : 0
      if (!reducedMotion && t > b.land && t < b.nod && t > dripAt) {
        // Still dripping, less and less often.
        dripAt = t + 0.12 + (t - b.land) * 0.14
        fx.spray(1, on(Math.round(t * 10) % 2 ? 'clawL' : 'clawR'), 0.05, 0.022)
      }
      fx.update(reducedMotion ? 99 : dt)
      if (!reducedMotion && t < b.end) out.lookAt(t > b.see && t < b.stare ? { x: -1.4, y: 0.05 } : { x: 0, y: 0 })
      return { frame, split: before < b.rip && t >= b.rip, jolt, done: t >= b.end }
    },
    follow() {
      if (t > b.shake && t < b.shake + SHAKE_SECONDS + 0.5) trail()
      // Leaning or swinging about the middle would dip one foot into the floor.
      const out = shown()
      out.root.updateMatrixWorld(true)
      const low = (out === member ? underfoot.member : underfoot.free!)()
      if (low < 0) {
        out.root.position.y -= low
        out.root.updateMatrixWorld(true)
      }
    },
    rewind() {
      release()
      t = next = jolt = dripAt = 0
      uniforms.uCrack.value = 0
      fx.reset()
      // The shell goes back round the character, whole again.
      const shell = husk.character.root
      shell.visible = false
      shell.position.set(0, 0, 0)
      shell.rotation.set(0, 0, 0)
      shell.scale.setScalar(huskScale)
      husk.pose(endingFrame(ending, 0))
      shell.userData.jumpY = 0
    },
    dispose() {
      release()
      warm.dispose()
      husk.dispose()
      fx.dispose()
      grown?.dispose()
    },
  }
}
