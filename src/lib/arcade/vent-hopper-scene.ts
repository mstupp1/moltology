/**
 * Vent Hopper's picture: the player's own 3D character bouncing up a vent shaft, from the glowing
 * chimneys of the deep, through dark water lit by its own life, to the bright coral near the
 * surface. Reads the sim state (vent-hopper-sim.ts) each frame; owns nothing about the rules.
 */
import {
  AdditiveBlending,
  Color,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three'
import type { BufferGeometry, Material, Texture } from 'three'
import type { Character3D } from '../avatar3d/character'
import { createArcadeStage, createContactShadows, createShake, glowTexture, HALF_FOV, type ArcadeScene, type ArcadeSceneOptions } from './arcade-stage'
import { anemone, branchCoral, brainCoral, CORALS, fish, jellyArms, jellyBell, join, paint, sandBed, scallop, scatter, seagrass, seaStack, STONE, stone, tubeSponge, wrapped } from './reef-kit'
import { createBestMarker, labelTexture, urchinGeometry } from './scene-kit'
import { createDrift, createPulses, createRays, createSparks, waterMaterial } from './water'
import { FIELD_H, FIELD_W, HALF_W, overPad, seededRandom, type HopperState, type Pad, type PadKind } from './vent-hopper-sim'

export interface HopperSceneOptions extends ArcadeSceneOptions {
  /** Painted art (bucket URLs). The scene has its own colours until it arrives. */
  art?: { backdrop?: string; sponge?: string; coral?: string; rock?: string; sand?: string }
}

export interface HopperScene extends ArcadeScene<HopperState> {
  /** Bounced off a pad: `pad` is its id. */
  bounce: (kind: PadKind, pad: number | null) => void
  /** Brittle coral broke underfoot. */
  crack: () => void
  /** Touched an urchin. */
  hit: () => void
  /** The run is over. */
  fall: () => void
  /** The player's best so far, in metres: a gold line lies across the shaft there. */
  setBest: (best: number) => void
}

/** How tall the climber is drawn, in field units (its hit box is a little shorter). */
const CLIMBER_HEIGHT = 1.15
/** Turned this far toward the way it steers, so the face still shows. */
const FACE_YAW = 0.6
/** How far the bubbles, fish and far rocks repeat, going up. */
const FAR_STRIP = 34
/** Wall pieces are laid out one to a slot this tall, on each side. */
const SLOT = 1.25

/** How the water changes on the way up. Heights in metres; colours blend from one to the next. */
const WATERS = [
  { at: 0, back: '#7d6a86', fog: '#101f33', stone: '#b08d80', under: '#ff7434', glow: 2.6, sun: 1.5, motes: '#ffb27a', rays: 0.05 },
  { at: 130, back: '#6f74b8', fog: '#13224a', stone: '#8f86bd', under: '#a55cff', glow: 2, sun: 1.6, motes: '#c9a8ff', rays: 0.1 },
  { at: 330, back: '#6c9fd6', fog: '#123a68', stone: '#7fa0bf', under: '#2fd0c8', glow: 1.4, sun: 2, motes: '#8ff5e4', rays: 0.18 },
  { at: 650, back: '#a9dcea', fog: '#1b7ba0', stone: '#a5b8a8', under: '#67d8e8', glow: 0.8, sun: 2.7, motes: '#dff8ff', rays: 0.32 },
  { at: 1200, back: '#ffffff', fog: '#49bcd2', stone: '#cbd0ae', under: '#b8f1ff', glow: 0.6, sun: 3.2, motes: '#ffffff', rays: 0.5 },
].map((w) => ({ ...w, back: new Color(w.back), fog: new Color(w.fog), stone: new Color(w.stone), under: new Color(w.under), motes: new Color(w.motes) }))

/** Which stretch of the climb a height is in, and how far through it. */
function waterAt(height: number) {
  let i = 0
  while (i < WATERS.length - 2 && height >= WATERS[i + 1].at) i++
  const a = WATERS[i]
  const b = WATERS[i + 1]
  return { a, b, t: Math.min(1, Math.max(0, (height - a.at) / (b.at - a.at))) }
}

/** A round pad one unit across with its top at 0: `profile` is [out, down] from the middle of the top. */
function roundPad(profile: [number, number][], ruffle: number, tone: (t: number, out: Color) => void): BufferGeometry {
  const g = new LatheGeometry(
    profile.map(([x, y]) => new Vector2(x, y)).reverse(),
    36,
  )
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const z = p.getZ(i)
    const out = Math.hypot(x, z) * 2
    const k = 1 + ruffle * out * Math.sin(Math.atan2(z, x) * 7)
    p.setXYZ(i, x * k, p.getY(i), z * k)
  }
  g.computeVertexNormals()
  const deepest = Math.min(...profile.map(([, y]) => y))
  return paint(g, (v, _n, out) => tone(1 - v.y / deepest, out))
}

type Kind = Exclude<PadKind, 'floor'>

interface PadNode {
  kind: Kind
  group: Group
  /** What squashes when landed on. */
  body: Group
  halves?: Mesh[]
  lid?: Object3D
  /** Clock times, or -9 for never. */
  broke: number
  opened: number
  pressed: number
}

export function createHopperScene(canvas: HTMLCanvasElement, options: HopperSceneOptions = {}): HopperScene {
  const sun = new DirectionalLight(0xeafaff, 2.2)
  const stage = createArcadeStage(canvas, options, { fog: WATERS[0].fog, exposure: 1.12, sun })
  const { scene, camera, clock, low, motion } = stage
  const water = WATERS[0].fog.clone()
  scene.background = water
  const fog = scene.fog as Fog
  fog.color.copy(water)
  sun.position.set(-5, 16, 11)
  scene.add(sun, sun.target)
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 11, bottom: -11, near: 3, far: 36 })
  // Light from the vents below, which cools and fades on the way up.
  const under = new DirectionalLight('#ff7434', 2)
  under.position.set(1.5, -8, 5)
  const hemi = new HemisphereLight(0x8fdcf5, 0x1b2a3a, 1)
  scene.add(under, under.target, hemi)

  const rand = seededRandom(20261125)
  const own = <T extends Material>(m: T) => stage.own(m)
  const rock = own(waterMaterial(clock, { vertexColors: true, triplanar: 0.4, caustics: 0.4, roughness: 0.95, rim: { color: '#8fd8ff', strength: 0.35 } }))
  const sponge = own(waterMaterial(clock, { vertexColors: true, triplanar: 0.9, caustics: 0.35, roughness: 0.75, rim: { color: '#fff0c2', strength: 0.9 } }))
  const teal = own(waterMaterial(clock, { vertexColors: true, caustics: 0.35, roughness: 0.35, rim: { color: '#c9fff4', strength: 1.3 } }))
  const plate = own(waterMaterial(clock, { vertexColors: true, triplanar: 0.8, caustics: 0.3, roughness: 0.6, side: DoubleSide, rim: { color: '#ffd7ee', strength: 0.9 } }))
  const shell = own(waterMaterial(clock, { vertexColors: true, caustics: 0.35, roughness: 0.3, side: DoubleSide, rim: { color: '#ffffff', strength: 0.6 } }))
  const pearl = own(waterMaterial(clock, { color: '#fff3ea', emissive: '#ffc9e8', emissiveIntensity: 0.55, roughness: 0.1, metalness: 0.15, caustics: 0, rim: { color: '#ffffff', strength: 0.9 } }))
  const spines = own(waterMaterial(clock, { vertexColors: true, caustics: 0.2, roughness: 0.4, rim: { color: '#ff7fe0', strength: 1.5 } }))
  const growth = own(waterMaterial(clock, { vertexColors: true, caustics: 0.35, roughness: 0.65, side: DoubleSide, rim: { color: '#ffe3cf', strength: 0.4 } }))
  // Life that lights itself, in the dark middle of the climb.
  const living = own(waterMaterial(clock, { vertexColors: true, color: '#ffffff', emissive: '#3fd8ff', emissiveIntensity: 0.18, caustics: 0, roughness: 0.4, side: DoubleSide, rim: { color: '#a8f6ff', strength: 1.6 }, sway: motion ? { amount: 0.14, speed: 1.8 } : undefined }))
  const weed = own(waterMaterial(clock, { vertexColors: true, caustics: 0.35, roughness: 0.8, side: DoubleSide, sway: motion ? { amount: 0.16, speed: 1.3 } : undefined }))
  const fringe = own(waterMaterial(clock, { color: '#8ff5e2', emissive: '#2fb7a6', emissiveIntensity: 0.5, transparent: true, opacity: 0.75, depthWrite: false, caustics: 0, side: DoubleSide, sway: motion ? { amount: 0.3, speed: 3, hang: true } : undefined }))
  const sand = own(waterMaterial(clock, { color: '#8f7a5c', caustics: 0.3, roughness: 1 }))
  const glowMap = stage.own(glowTexture())
  const glowOf = (color: string, opacity: number) => own(new MeshBasicMaterial({ map: glowMap, color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, fog: false }))
  const glowPlane = stage.own(new PlaneGeometry(1, 1))

  // The shaft's walls: one slot at a time by height, each with its own rock and growth, laid out
  // again only when the view has climbed a slot.
  const layers = {
    stone: { mesh: new InstancedMesh(stone(1.35, rand, { color: STONE[1] }), rock, 60), n: 0 },
    ledge: { mesh: new InstancedMesh(stone(0.8, rand, { color: STONE[3], squash: 0.55, detail: 3 }), rock, 40), n: 0 },
    worms: { mesh: new InstancedMesh(join([tubeSponge(0.95, rand, '#e9dfd2'), anemone(0.13, rand, '#ff3b2f', '#ff9a7a').translate(0.02, 0.88, 0.02)]), growth, 30), n: 0 },
    embers: { mesh: new InstancedMesh(glowPlane, glowOf('#ff7a35', 0.5), 24), n: 0 },
    lamps: { mesh: new InstancedMesh(anemone(0.4, rand, '#2a6cff', '#8ffcff'), living, 30), n: 0 },
    lampFans: { mesh: new InstancedMesh(branchCoral(1, rand, '#8a4dff', { fan: true, depth: 4 }), living, 24), n: 0 },
    halos: { mesh: new InstancedMesh(glowPlane, glowOf('#4fd2ff', 0.34), 30), n: 0 },
    coral: { mesh: new InstancedMesh(branchCoral(0.95, rand, CORALS[0]), growth, 24), n: 0 },
    fans: { mesh: new InstancedMesh(branchCoral(1.1, rand, CORALS[3], { fan: true, depth: 4 }), growth, 24), n: 0 },
    heads: { mesh: new InstancedMesh(brainCoral(0.42, rand, CORALS[1]), growth, 24), n: 0 },
    grass: { mesh: new InstancedMesh(seagrass(1, rand), weed, 30), n: 0 },
  }
  type Layer = keyof typeof layers
  for (const { mesh } of Object.values(layers)) {
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.frustumCulled = false
    scene.add(mesh)
  }
  const at = new Object3D()
  const tone = new Color()
  const put = (layer: Layer, x: number, y: number, z: number, size: number, tip = 0, turn = 0, color?: Color) => {
    const l = layers[layer]
    if (l.n >= l.mesh.instanceMatrix.count) return
    at.position.set(x, y, z)
    at.rotation.set(0, turn, tip, 'ZYX')
    at.scale.setScalar(size)
    at.updateMatrix()
    l.mesh.setMatrixAt(l.n, at.matrix)
    if (color) l.mesh.setColorAt(l.n, color)
    l.n++
  }
  let laidFrom = NaN
  const layWalls = (bottom: number, height: number) => {
    const from = Math.floor(bottom / SLOT) - 2
    if (from === laidFrom) return
    laidFrom = from
    for (const l of Object.values(layers)) l.n = 0
    const slots = Math.ceil(height / SLOT) + 5
    for (let i = from; i < from + slots; i++) {
      if (i < -5) continue
      for (const side of [-1, 1]) {
        const r = seededRandom((i + 50) * 2 + (side > 0 ? 1 : 0) + 7000)
        r()
        const y = i * SLOT + r() * 0.5
        const { a, b, t } = waterAt(y + (r() - 0.5) * 90)
        // All of it stands behind the climber, who is never hidden while wrapping round an edge.
        const x = side * (HALF_W + 1.4 + r() * 0.35)
        tone.copy(a.stone).lerp(b.stone, t).multiplyScalar(0.9 + r() * 0.25)
        put('stone', x, y, -2 - r() * 0.9, 0.85 + r() * 0.5, r() * 6, r() * 6, tone)
        if (r() < 0.55) put('ledge', side * (HALF_W + 0.6 + r() * 0.3), y + 0.3, -1.05 + r() * 0.2, 0.6 + r() * 0.5, side * r() * 0.3, r() * 6, tone)
        if (y < 0.4 || r() < 0.3) continue
        // Growth leans out of the wall into the shaft, short of the way up.
        const lean = side * (0.5 + r() * 0.6)
        const gx = side * (HALF_W + 0.2 + r() * 0.2)
        const gz = -0.6 + r() * 0.15
        const size = 0.7 + r() * 0.5
        const where = t < r() ? a.at : b.at
        const pick = r()
        if (where === 0) {
          put('worms', gx + side * 0.34, y, gz, size, lean * 0.7, r() * 6)
          if (pick < 0.6) put('embers', side * (HALF_W + 0.1), y - 0.4, gz - 0.1, 2.2 + r() * 1.6)
        } else if (where < 600) {
          if (pick < 0.55) put('lamps', gx, y, gz, size * 0.95, lean, r() * 6)
          else put('lampFans', gx, y, gz, size, lean, (r() - 0.5) * 0.8)
          put('halos', side * (HALF_W - 0.1), y + 0.1, gz - 0.3, 1.9 + r())
        } else if (pick < 0.3) put('coral', gx, y, gz, size, lean, r() * 6)
        else if (pick < 0.55) put('fans', gx, y, gz, size, lean, (r() - 0.5) * 0.8)
        else if (pick < 0.75) put('heads', gx, y, gz, size, lean, r() * 6)
        else put('grass', gx, y, gz, size, lean, r() * 6)
      }
    }
    for (const { mesh, n } of Object.values(layers)) {
      mesh.count = n
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }

  // The vent floor at the start: sand, chimneys and the glow they stand in.
  const floor = new Group()
  const bed = new Mesh(sandBed(30, -8, 30, 6, 0.1), sand)
  bed.receiveShadow = true
  bed.position.x = -7
  floor.add(bed)
  const chimney = stage.own(seaStack(6, 0.62, rand, STONE[2]))
  const ventGlow = glowOf('#ff8a3c', 0.85)
  const vents: { x: number; y: number; z: number }[] = []
  for (const [x, h, z] of [
    [-3.1, 2.1, -3.4],
    [2.3, 3, -4.6],
    [3.9, 1.4, -3],
    [-1.2, 1.1, -5.4],
  ]) {
    const mesh = new Mesh(chimney, rock)
    mesh.position.set(x, h, z)
    mesh.scale.set(0.85, 1, 0.85)
    const light = new Mesh(glowPlane, ventGlow)
    light.position.set(x, h + 0.15, z + 0.7)
    light.scale.setScalar(2.4)
    floor.add(mesh, light)
    vents.push({ x, y: h, z })
  }
  floor.add(
    scatter(
      stone(0.4, rand, { detail: 3, squash: 0.65, color: STONE[2] }),
      rock,
      Array.from({ length: 14 }, () => ({ x: (rand() - 0.5) * 11, y: 0.02, z: rand() < 0.5 ? -1.6 - rand() * 4 : 2.6 + rand() * 9, scale: 0.5 + rand() * 0.9, turn: rand() * 6 })),
    ),
  )
  scene.add(floor)

  // Far life: dim jellies and shoals that slide by more slowly than the walls.
  const far = new Group()
  const jellySkin = own(waterMaterial(clock, { vertexColors: true, emissive: '#6a5cff', emissiveIntensity: 0.5, transparent: true, opacity: 0.26, depthWrite: false, caustics: 0, side: DoubleSide, rim: { color: '#a9bcff', strength: 0.6 } }))
  const jellyTail = own(waterMaterial(clock, { color: '#b9c4ff', emissive: '#5a62ff', emissiveIntensity: 0.5, transparent: true, opacity: 0.16, depthWrite: false, caustics: 0, side: DoubleSide, sway: motion ? { amount: 0.22, speed: 1.8, hang: true } : undefined }))
  const jellies = Array.from({ length: 7 }, (_, i) => ({ x: (rand() - 0.5) * 9, y: (i / 7) * FAR_STRIP + rand() * 2, z: -5 - rand() * 5, scale: 0.6 + rand() * 0.9, turn: rand() * 6 }))
  far.add(scatter(jellyBell(0.6, '#8f9bff', '#e6ecff'), jellySkin, jellies, { repeat: FAR_STRIP, along: 'y' }), scatter(jellyArms(0.55, 1.5, rand), jellyTail, jellies, { repeat: FAR_STRIP, along: 'y' }))
  const fishSkin = own(waterMaterial(clock, { vertexColors: true, caustics: 0.3, roughness: 0.45, side: DoubleSide, wiggle: motion ? 0.12 : 0 }))
  const shoal = scatter(
    fish('#ffb14a', '#fff0c9'),
    fishSkin,
    Array.from({ length: 16 }, (_, i) => ({ x: (i % 4) * 0.9 + rand() * 0.6, y: Math.floor(i / 4) * 0.5 + rand() * 0.3, z: rand() * 1.2, scale: 0.36 + rand() * 0.2 })),
  )
  scene.add(far, shoal)
  let shoalAt = 6

  const rays = createRays(clock, { strength: 0.1, slant: 0.3, scale: 0.9 })
  rays.mesh.renderOrder = -1
  const drift = createDrift(clock, new Vector3(13, 26, 6), low ? 80 : 130, { bubbles: 0.45 })
  const sparks = createSparks(220)
  const pulses = createPulses(5)
  scene.add(rays.mesh, drift.points, sparks.points, ...pulses.meshes)

  // Painted art.
  const tiled = (t: Texture) => {
    t.wrapS = t.wrapT = RepeatWrapping
    return t
  }
  stage.load(options.art?.sponge, (t) => {
    sponge.map = tiled(t)
    sponge.color.setScalar(1.7)
    sponge.needsUpdate = true
  })
  stage.load(options.art?.coral, (t) => {
    plate.map = tiled(t)
    plate.color.setScalar(1.6)
    plate.needsUpdate = true
  })
  stage.load(options.art?.rock, (t) => {
    rock.map = tiled(t)
    rock.color.setRGB(14, 6.2, 4.6)
    rock.needsUpdate = true
  })
  stage.load(options.art?.sand, (t) => {
    sand.map = tiled(t)
    sand.color.set('#b79e78')
    sand.needsUpdate = true
  })
  const BACK = 30
  let backdrop: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null
  stage.load(options.art?.backdrop, (t) => {
    backdrop = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: tiled(t), fog: false, depthWrite: false, toneMapped: false }))
    backdrop.renderOrder = -2
    scene.add(backdrop)
    resize()
  })

  // Pads: each kind's shapes built once, copies kept and reused.
  const cushion = [0, 1, 2].map((i) => {
    const base = new Color(['#ffd79a', '#ffb27c', '#fff6c4'][i])
    const dark = base.clone().multiplyScalar(0.42)
    return stage.own(
      roundPad(
        [
          [0, -0.05],
          [0.2, -0.035],
          [0.36, 0],
          [0.45, -0.035],
          [0.5, -0.14],
          [0.49, -0.26],
          [0.42, -0.38],
          [0.28, -0.46],
          [0, -0.48],
        ],
        0.045 + i * 0.012,
        (t, out) => out.copy(dark).lerp(base, Math.min(1, 0.15 + t * 0.95)),
      ),
    )
  })
  const raft = stage.own(
    roundPad(
      [
        [0, -0.07],
        [0.25, -0.055],
        [0.4, -0.01],
        [0.48, 0],
        [0.5, -0.05],
        [0.44, -0.16],
        [0.25, -0.26],
        [0, -0.3],
      ],
      0.05,
      (t, out) => out.set('#0c6f74').lerp(tone.set('#6ff2dc'), t * t),
    ),
  )
  const raftFringe = stage.own(jellyArms(0.42, 0.75, rand).translate(0, -0.12, 0))
  // Two halves of a thin plate, with a jagged crack between them.
  const halves = [-1, 1].map((side) => {
    const g = roundPad(
      [
        [0, -0.02],
        [0.3, -0.015],
        [0.46, 0],
        [0.5, -0.03],
        [0.46, -0.13],
        [0.28, -0.22],
        [0, -0.25],
      ],
      0.07,
      (t, out) => out.set('#a8447a').lerp(tone.set('#ffe2f0'), t),
    )
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const crack = side * (0.045 + 0.03 * Math.sin(p.getZ(i) * 24))
      if (p.getX(i) * side < crack * side) p.setX(i, crack)
    }
    return stage.own(g)
  })
  const lowerShell = stage.own(scallop(1.2, rand, '#8f7be0'))
  const upperShell = stage.own(scallop(1.2, rand, '#b7a4f5', true).translate(0, 0, 0.46))
  const pearlBall = stage.own(new SphereGeometry(0.15, 20, 14))
  const pearlGlow = glowOf('#ffc4ea', 0.55)
  const makePad = (kind: Kind): PadNode => {
    const group = new Group()
    const body = new Group()
    group.add(body)
    group.visible = false
    scene.add(group)
    const node: PadNode = { kind, group, body, broke: -9, opened: -9, pressed: -9 }
    const solid = (g: BufferGeometry, m: Material, into: Object3D = body) => {
      const mesh = new Mesh(g, m)
      mesh.castShadow = mesh.receiveShadow = !low
      into.add(mesh)
      return mesh
    }
    if (kind === 'sponge') solid(cushion[0], sponge)
    else if (kind === 'drift') {
      solid(raft, teal)
      body.add(new Mesh(raftFringe, fringe))
    } else if (kind === 'brittle') node.halves = halves.map((g) => solid(g, plate))
    else {
      solid(lowerShell, shell)
      const lid = new Group()
      lid.position.z = -0.46
      solid(upperShell, shell, lid)
      node.lid = lid
      solid(pearlBall, pearl).position.set(0, 0, 0.12)
      const glow = new Mesh(glowPlane, pearlGlow)
      glow.position.set(0, 0.1, 0.3)
      glow.scale.setScalar(1.5)
      body.add(lid, glow)
    }
    return node
  }
  const spare: Record<Kind, PadNode[]> = { sponge: [], drift: [], brittle: [], clam: [] }
  for (const [kind, count] of [
    ['sponge', 14],
    ['drift', 9],
    ['brittle', 6],
    ['clam', 3],
  ] as [Kind, number][]) {
    for (let i = 0; i < count; i++) spare[kind].push(makePad(kind))
  }
  const pads = new Map<number, PadNode>()
  const takePad = (p: Pad, kind: Kind): PadNode => {
    const node = spare[kind].pop() ?? makePad(kind)
    node.group.visible = true
    node.broke = node.opened = node.pressed = -9
    node.body.scale.setScalar(1)
    node.group.rotation.z = 0
    const face = node.body.children[0] as Mesh
    if (kind === 'sponge') face.geometry = cushion[Math.floor(p.variant * 3)]
    if (kind !== 'clam') node.group.scale.set(p.w, 1, Math.min(1.15, p.w * 0.8))
    node.group.rotation.y = kind === 'sponge' ? 0 : (p.variant - 0.5) * 0.3
    node.halves?.forEach((h) => {
      h.position.set(0, 0, 0)
      h.rotation.z = 0
      h.scale.setScalar(1)
    })
    pads.set(p.id, node)
    return node
  }
  const letGo = (id: number, node: PadNode) => {
    node.group.visible = false
    spare[node.kind].push(node)
    pads.delete(id)
  }

  const urchinShape = stage.own(urchinGeometry({ full: true }))
  const urchinGlow = glowOf('#e04dff', 0.3)
  const makeUrchin = () => {
    const mesh = new Mesh(urchinShape, spines)
    mesh.castShadow = !low
    const halo = new Mesh(glowPlane, urchinGlow)
    halo.scale.setScalar(2.4)
    const group = new Group()
    group.add(halo, mesh)
    group.visible = false
    scene.add(group)
    return { group, mesh }
  }
  const spareUrchins = [makeUrchin(), makeUrchin(), makeUrchin()]
  const urchins = new Map<number, ReturnType<typeof makeUrchin>>()

  // Height markers every 100 m: a faint line across the shaft and its number.
  const lineSkin = own(new MeshBasicMaterial({ color: '#d5f5ff', transparent: true, opacity: 0.28, depthWrite: false, fog: false }))
  const markers = [0, 1].map(() => {
    const label = labelTexture()
    stage.own(label.texture)
    const group = new Group()
    const text = new Mesh(new PlaneGeometry(1.8, 0.45), new MeshBasicMaterial({ map: label.texture, transparent: true, depthWrite: false, fog: false }))
    text.position.set(-HALF_W + 1.5, 0.27, 0)
    group.add(new Mesh(new PlaneGeometry(FIELD_W, 0.035), lineSkin), text)
    group.position.z = -0.8
    scene.add(group)
    return { group, label, value: -1 }
  })

  const bestMarker = stage.own(createBestMarker('line', FIELD_W))
  bestMarker.group.visible = false
  bestMarker.group.position.z = -0.7
  scene.add(bestMarker.group)
  let best = 0

  // The climber, and its shadow on whatever it would land on.
  const climber = new Group()
  scene.add(climber)
  const landing = createContactShadows(stage)(1)
  landing.renderOrder = 2
  scene.add(landing)
  let character: Character3D | null = null
  const shake = createShake(motion)
  let now = 0
  let yaw = 0
  let spin = 0
  let lean = 0
  let wobble = 0
  let pressed = -9
  let falling = false
  let trail = 0
  let plume = 0

  let viewH = FIELD_H
  let distance = 30
  const resize = () => {
    const aspect = stage.fit()
    // The whole field shows: a wide screen fits its height, a tall phone fits its width and shows a
    // little more water below.
    viewH = Math.max(FIELD_H, FIELD_W / aspect)
    distance = viewH / 2 / HALF_FOV
    fog.near = distance + 1
    fog.far = distance + 26
    for (const p of [drift, sparks]) p.pointScale.value = stage.pointScale()
    laidFrom = NaN
  }
  resize()

  return {
    setLook(look) {
      character = stage.character(look, climber, CLIMBER_HEIGHT)
      character.setFall(falling)
    },
    draw(state, dt, time) {
      now = time
      clock.uTime.value = time
      const camY = state.camY
      const viewBottom = camY + FIELD_H - viewH
      const centerY = viewBottom + viewH / 2

      // The water, its light and its life change with height.
      const { a, b, t } = waterAt(Math.max(0, camY))
      water.copy(a.fog).lerp(b.fog, t)
      fog.color.copy(water)
      under.color.copy(a.under).lerp(b.under, t)
      under.intensity = a.glow + (b.glow - a.glow) * t
      sun.intensity = a.sun + (b.sun - a.sun) * t
      hemi.intensity = 0.8 + 0.5 * Math.min(1, camY / 900)
      rays.strength.value = a.rays + (b.rays - a.rays) * t
      drift.color.copy(a.motes).lerp(b.motes, t)
      sun.position.y = centerY + 15
      sun.target.position.y = centerY
      under.position.y = centerY - 9
      under.target.position.y = centerY

      layWalls(viewBottom, viewH)
      floor.visible = viewBottom < 3
      if (floor.visible && motion) {
        plume -= dt
        if (plume <= 0) {
          plume = 0.05
          const v = vents[Math.floor(Math.random() * vents.length)]
          sparks.spray({ x: v.x, y: v.y + 0.1, z: v.z + 0.4, count: 1, color: Math.random() < 0.5 ? '#ffb066' : '#ffe9cf', speed: 0.7, up: 1, fall: -2.2, size: 0.24, life: 1.6, bubble: Math.random() < 0.6, spread: 0.22 })
        }
      }

      // Pads: bring one in for each the rules have, let go of those left behind.
      trail -= dt
      let landAt: Pad | null = null
      for (const p of state.pads) {
        if (!p.broken && p.y <= state.y + 0.05 && (!landAt || p.y > landAt.y) && overPad(state.x, p)) landAt = p
        if (p.kind === 'floor') continue
        const node = pads.get(p.id) ?? takePad(p, p.kind)
        node.group.position.set(p.x, p.y, 0)
        // Squashed under a bounce, springing back with a wobble.
        const since = time - node.pressed
        const k = motion && since < 0.7 ? Math.exp(-since * 8) * Math.cos(since * 26) : 0
        node.body.scale.set(1 + 0.13 * k, 1 - 0.42 * k, 1 + 0.08 * k)
        node.body.position.y = -0.09 * k
        if (p.kind === 'drift') {
          node.group.rotation.z = -p.vx * 0.045 + (motion ? Math.sin(time * 2 + p.variant * 9) * 0.03 : 0)
          if (trail <= 0 && p.y > viewBottom && p.y < viewBottom + viewH)
            sparks.spray({ x: p.x - Math.sign(p.vx) * p.w * 0.45, y: p.y - 0.18, z: 0.2, count: 1, color: '#c9fff4', speed: 0.3, up: 0, fall: -0.8, size: 0.16, life: 0.9, bubble: true, spread: 0.1 })
        }
        if (node.halves) {
          if (p.broken) {
            if (node.broke < 0) node.broke = time
            // The halves split, tip away from each other and sink.
            const gone = time - node.broke
            node.halves.forEach((h, i) => {
              const side = i === 0 ? -1 : 1
              h.position.set(side * gone * 0.7, -gone * gone * 7, 0)
              h.rotation.z = -side * gone * 2.4
              h.scale.setScalar(Math.max(0.001, 1 - gone * 1.3))
            })
          } else if (motion) node.group.rotation.z = Math.sin(time * 40) * 0.15 * Math.max(0, Math.sin(time * 1.3 + p.variant * 11) - 0.85)
        }
        if (node.lid) {
          // Clams breathe a little, and snap wide open when bounced on.
          const open = Math.max(0, 1 - (time - node.opened) / 0.6)
          node.lid.rotation.x = -(0.62 + (motion ? 0.07 * Math.sin(time * 2.5 + p.variant * 7) : 0) + 0.9 * Math.sin(open * Math.PI * 0.5))
        }
      }
      if (trail <= 0) trail = 0.12
      for (const [id, node] of pads) if (!state.pads.some((p) => p.id === id)) letGo(id, node)

      // Where it will come down: a soft shadow on the pad below.
      landing.visible = Boolean(landAt) && state.phase !== 'dead'
      if (landAt) {
        const drop = Math.min(1, Math.max(0, state.y - landAt.y) / 7)
        landing.position.set(state.x, landAt.y + (landAt.kind === 'floor' ? 0.05 : 0.03), 0.1)
        const size = 1.05 - 0.5 * drop
        landing.scale.set(size, 1, size * 0.6)
      }

      for (const u of state.urchins) {
        let node = urchins.get(u.id)
        if (!node) {
          node = spareUrchins.pop() ?? makeUrchin()
          node.group.visible = true
          node.group.scale.setScalar((u.r / 0.34) * 1.25)
          urchins.set(u.id, node)
        }
        node.group.position.set(u.x, u.y + (motion ? Math.sin(time * 1.6 + u.variant * 8) * 0.04 : 0), 0)
        node.mesh.rotation.set(time * 0.3 + u.variant * 5, time * 0.6 * Math.sign(u.vx), 0)
      }
      for (const [id, node] of urchins) {
        if (state.urchins.some((u) => u.id === id)) continue
        node.group.visible = false
        spareUrchins.push(node)
        urchins.delete(id)
      }

      bestMarker.group.visible = best > 0 && best > viewBottom - 1 && best < viewBottom + viewH + 1
      bestMarker.group.position.y = best
      if (best > 0 && state.best > best) bestMarker.pass()
      bestMarker.update(dt, time)
      const firstHundred = Math.max(1, Math.ceil(viewBottom / 100))
      markers.forEach((m, i) => {
        const value = (firstHundred + i) * 100
        m.group.visible = value < viewBottom + viewH + 1
        if (m.value !== value) {
          m.value = value
          m.label.set(`${value} m`)
        }
        m.group.position.y = value
      })

      // Behind it all.
      far.position.y = viewBottom - 3 + wrapped(viewBottom * 0.55, FAR_STRIP)
      shoalAt -= dt * 0.9
      if (shoalAt < -9) shoalAt = 8
      shoal.visible = camY > 260
      shoal.position.set(shoalAt, centerY + Math.sin(shoalAt * 0.4) * 2 + 2, -4.5)
      drift.corner.set(-6.5, viewBottom - 2, -4.5)
      rays.fit(0, centerY, -6, FIELD_W * 3.2, (viewH * (distance + 6)) / distance)
      if (backdrop) {
        // Far behind and sized to fill the view, sliding slowly as the climb goes on.
        const h = ((viewH * (distance + BACK)) / distance) * 1.04
        const w = Math.max(h * 0.5625, h * camera.aspect * 1.02)
        backdrop.scale.set(w, h, 1)
        backdrop.position.set(0, centerY, -BACK)
        backdrop.material.color.copy(a.back).lerp(b.back, t)
        const map = backdrop.material.map!
        map.repeat.set(w / h, 0.5625)
        map.offset.set(0.5 - w / h / 2, camY * 0.0025)
      }

      // The climber: turned toward where it steers, stretched at speed, spun by clams, flailing when
      // it drops away.
      const wantFall = state.phase === 'dead' || (state.vy < -12 && state.knocked === 0)
      if (character) {
        if (wantFall !== falling) {
          falling = wantFall
          character.setFall(falling)
        }
        character.update(dt, time, motion)
      }
      const turn = Math.max(-1, Math.min(1, state.vx / 6))
      yaw += (turn * FACE_YAW - yaw) * (1 - Math.exp(-dt * 10))
      lean += (-turn * 0.2 - lean) * (1 - Math.exp(-dt * 10))
      if (spin > 0) spin = Math.max(0, spin - dt * Math.PI * 2 * 1.6)
      wobble += ((state.knocked > 0 ? 1 : 0) - wobble) * Math.min(1, dt * 10)
      climber.position.set(state.x, state.y, 0.25)
      climber.rotation.set(0, yaw + spin, lean + wobble * Math.sin(time * 30) * 0.35)
      const landedFor = time - pressed
      const squash = motion ? (landedFor < 0.4 ? -0.2 * Math.exp(-landedFor * 14) : 0) + Math.min(0.1, Math.max(0, state.vy - 9) * 0.009) : 0
      climber.scale.set(1 - squash * 0.5, 1 + squash, 1 - squash * 0.5)
      if (state.vy > 15 && motion) sparks.spray({ x: state.x, y: state.y, z: 0.1, count: 1, color: '#ffe1f4', speed: 0.5, up: 0, fall: -0.4, size: 0.2, life: 0.6, spread: 0.3 })

      sparks.update(dt)
      pulses.update(dt)
      const s = shake.update(dt, time)
      camera.position.set(s.x, centerY + s.y, distance)
      camera.lookAt(s.x, centerY + s.y, 0)
      stage.render()
    },
    bounce(kind, padId) {
      const node = padId === null ? undefined : pads.get(padId)
      pressed = now
      if (node) node.pressed = now
      const { x, y } = climber.position
      if (kind === 'clam') {
        character?.bounce(2.4)
        if (motion) spin = Math.PI * 2
        if (node) node.opened = now
        pulses.pulse(x, y + 0.2, { size: 3.4, color: '#ffc9ee', life: 0.55 })
        sparks.spray({ x, y, count: 20, color: '#ffe1f4', speed: 5, up: 0.7, fall: 6, size: 0.16, life: 0.7, spread: 0.4 })
      } else {
        character?.bounce(kind === 'floor' ? 1.2 : 1)
        pulses.pulse(x, y + 0.04, { size: 1.9, color: '#a8e6f0', life: 0.32, flat: true })
        sparks.spray({ x, y: y + 0.02, count: 6, color: kind === 'drift' ? '#c9fff4' : kind === 'floor' ? '#e4cd9c' : '#ffe3b0', speed: 2.4, up: 0.5, fall: 5, size: 0.13, life: 0.45, spread: 0.4 })
      }
    },
    crack() {
      sparks.spray({ x: climber.position.x, y: climber.position.y - 0.05, count: 16, color: '#ff9fce', speed: 3.4, up: 0.2, fall: 12, size: 0.16, life: 0.7, spread: 0.6 })
    },
    hit() {
      character?.tumble()
      shake.hit(0.24)
      const { x, y } = climber.position
      pulses.pulse(x, y + 0.6, { size: 2.6, color: '#ff8af0', life: 0.4 })
      sparks.spray({ x, y: y + 0.6, z: 0.7, count: 16, color: '#f2a4ff', speed: 5, up: 0.3, fall: 8, size: 0.15, life: 0.6 })
    },
    fall() {
      falling = true
      character?.setFall(true)
    },
    setBest(next) {
      best = next
    },
    reset() {
      for (const [id, node] of [...pads]) letGo(id, node)
      for (const node of urchins.values()) {
        node.group.visible = false
        spareUrchins.push(node)
      }
      urchins.clear()
      sparks.clear()
      pulses.clear()
      shake.clear()
      bestMarker.reset()
      spin = wobble = yaw = lean = 0
      pressed = -9
      falling = false
      laidFrom = NaN
      character?.setFall(false)
      character?.setPose('rest')
    },
    resize,
    ready: stage.ready,
    pace: stage.pace,
    dispose: stage.dispose,
  }
}
